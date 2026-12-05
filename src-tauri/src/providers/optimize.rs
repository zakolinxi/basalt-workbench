use std::time::Instant;

use tokio::sync::mpsc::unbounded_channel;
use tokio_util::sync::CancellationToken;

use crate::db::{get_provider_row, now, save_model_endpoint};
use crate::error::{AppError, AppResult};
use crate::model_interfaces;
use crate::models::{ModelEndpoint, ModelEndpointView, Provider};
use crate::state::AppState;

use super::{chat_adapter, load_chat_runtime, routing, ChatMessage, ChatRequest, ProviderRuntime};

fn official_openai(provider: &Provider) -> bool {
    if !routing::openai(&provider.protocol) {
        return false;
    }
    let base = super::base_url::normalize_base_url(&provider.base_url, &provider.protocol);
    url::Url::parse(&base).is_ok_and(|url| {
        url.scheme() == "https"
            && url.host_str() == Some("api.openai.com")
            && url.port().is_none()
            && url.username().is_empty()
            && url.password().is_none()
            && url.path().trim_end_matches('/') == "/v1"
    })
}

fn evidence<'a>(
    provider: &Provider,
    model: &str,
    cached: Option<&'a ModelEndpoint>,
) -> Option<&'a ModelEndpoint> {
    cached.filter(|r| r.provider_id == provider.id && r.model == model && r.latency_ms.is_some())
}

pub fn route(provider: &Provider, model: &str, cached: Option<&ModelEndpoint>) -> routing::Plan {
    let pin = provider
        .models
        .iter()
        .find(|m| m.id == model)
        .and_then(|m| m.protocol_override.as_deref());
    routing::plan(
        &provider.protocol,
        &provider.gateway_protocols,
        official_openai(provider),
        model,
        pin,
        evidence(provider, model, cached).map(|r| r.protocol.as_str()),
    )
}

async fn probe(
    client: &reqwest::Client,
    rt: &ProviderRuntime,
    model: &str,
    protocol: &str,
) -> AppResult<u64> {
    let mut rt = rt.clone();
    rt.provider.protocol = protocol.into();
    rt.provider.stream = false;
    rt.provider.timeout_secs = rt.provider.timeout_secs.clamp(5, 20);
    // Probe the base protocol, not optional user tuning that can override the output budget.
    rt.provider.params = serde_json::json!({});
    let request = ChatRequest {
        model: model.into(),
        messages: vec![ChatMessage::text("user", "Reply OK.")],
        tools: Vec::new(),
        max_tokens: Some(32),
        temperature: None,
        reasoning_effort: None,
        cache_prompt: false,
    };
    let (tx, _rx) = unbounded_channel();
    let token = CancellationToken::new();
    let started = Instant::now();
    chat_adapter(protocol)?
        .chat(client, &rt, &request, &tx, &token)
        .await?;
    Ok(started.elapsed().as_millis() as u64)
}

fn try_alternate(error: &AppError) -> bool {
    matches!(
        error,
        AppError::HttpStatus {
            probe_alternate: true,
            ..
        } | AppError::ProtocolMismatch(_)
    ) || matches!(error, AppError::Http(e) if e.is_decode() && !e.is_timeout())
}

pub async fn detect(
    state: &AppState,
    provider_id: &str,
    model: &str,
) -> AppResult<ModelEndpointView> {
    let rt = load_chat_runtime(state, provider_id)?;
    if !rt.provider.models.iter().any(|m| m.id == model) {
        return Err(AppError::msg("请先保存该模型，再检测接口"));
    }
    let (protocol, latency) = detect_protocol(&state.http, &rt, model).await?;
    let endpoint = ModelEndpoint {
        provider_id: provider_id.into(),
        model: model.into(),
        protocol,
        latency_ms: Some(latency),
        checked_at: now(),
    };
    let conn = state.db();
    let current = get_provider_row(&conn, provider_id)?;
    if current.updated_at != rt.provider.updated_at {
        return Err(AppError::msg("检测期间供应商配置已变化，请重新检测"));
    }
    save_model_endpoint(&conn, &endpoint)?;
    Ok(endpoint_view(&current, model, Some(&endpoint)))
}

async fn detect_protocol(
    client: &reqwest::Client,
    rt: &ProviderRuntime,
    model: &str,
) -> AppResult<(String, u64)> {
    let mut failures = Vec::new();
    let probes = route(&rt.provider, model, None).probes;
    if probes.is_empty() {
        return Err(AppError::msg("当前模型 ID 不适用于所选接口"));
    }
    for protocol in probes {
        match probe(client, rt, model, &protocol).await {
            Ok(latency) => return Ok((protocol, latency)),
            Err(error) => {
                let summary = match &error {
                    AppError::HttpStatus { status, .. } => format!("HTTP {status}"),
                    AppError::ProtocolMismatch(_) => "响应格式不匹配".into(),
                    AppError::Http(e) if e.is_decode() => "响应无法解析".into(),
                    AppError::Http(e) if e.is_timeout() => "请求超时".into(),
                    AppError::Http(e) if e.is_connect() => "连接失败".into(),
                    _ => "请检查模型 ID、密钥以及该接口的可用性".into(),
                };
                failures.push(format!("{protocol}：{summary}"));
                if !try_alternate(&error) {
                    break;
                }
            }
        }
    }
    Err(AppError::msg(failures.join("；")))
}

pub fn endpoint_view(
    provider: &Provider,
    model: &str,
    cached: Option<&ModelEndpoint>,
) -> ModelEndpointView {
    let plan = route(provider, model, cached);
    let protocol = plan.protocol;
    let measured = evidence(provider, model, cached)
        .filter(|r| r.protocol == protocol && plan.reason != "invalid_model_path");
    let profile = plan
        .preferred
        .and_then(|_| model_interfaces::profile(model));
    ModelEndpointView {
        request_path: routing::path(&protocol, model, provider.stream),
        model: model.into(),
        selection: plan.selection,
        reason: plan.reason,
        probe_protocols: plan.probes,
        protocol,
        latency_ms: measured.and_then(|r| r.latency_ms),
        checked_at: measured.map(|r| r.checked_at.clone()),
        recommended_protocol: plan.preferred.map(String::from),
        cost_tier: profile.as_ref().map(|p| p.cost_tier.clone()),
        speed: profile.as_ref().map(|p| p.speed.clone()),
        note: profile.as_ref().map(|p| p.note.clone()),
        source: profile.map(|p| p.source),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ModelCapabilities;
    use serde_json::json;

    fn provider(protocol: &str, base: &str) -> Provider {
        serde_json::from_value(json!({
            "id":"test", "name":"Test", "protocol":protocol, "baseUrl":base, "category":"chat",
            "hasKey":false, "models":[{"id":"gpt-5", "name":"Alias", "capabilities":ModelCapabilities::chat_baseline(true)}],
            "enabled":true, "isTemplate":false, "timeoutSecs":6, "stream":true,
            "headers":{}, "params":{}, "createdAt":"", "updatedAt":""
        })).unwrap()
    }

    #[test]
    fn preview_and_cache_are_scoped_to_the_same_model_and_provider() {
        let mut p = provider("openai_chat", "https://api.openai.com/v1");
        assert_eq!(route(&p, "gpt-5", None).protocol, "openai_responses");
        p.base_url = "https://api.openai.com.example/v1".into();
        let mut row = ModelEndpoint {
            provider_id: "other".into(),
            model: "gpt-5".into(),
            protocol: "openai_responses".into(),
            latency_ms: Some(0),
            checked_at: "now".into(),
        };
        assert_eq!(endpoint_view(&p, "gpt-5", Some(&row)).latency_ms, None);
        row.provider_id = p.id.clone();
        assert_eq!(route(&p, "gpt-4o", Some(&row)).selection, "configured");
        assert_eq!(route(&p, "gpt-5", Some(&row)).selection, "detected");
        p.gateway_protocols = vec!["openai_chat".into(), "anthropic".into()];
        let view = endpoint_view(&p, "claude-test", None);
        assert_eq!(view.protocol, "anthropic");
        assert_eq!(view.request_path.as_deref(), Some("messages"));
    }

    #[tokio::test]
    async fn probe_falls_back_on_missing_endpoint_not_on_auth_or_rate_limit() {
        use axum::{
            http::{StatusCode, Uri},
            routing::post,
            Json, Router,
        };
        use std::sync::{Arc, Mutex};
        for status in [
            StatusCode::NOT_FOUND,
            StatusCode::UNAUTHORIZED,
            StatusCode::TOO_MANY_REQUESTS,
        ] {
            let calls = Arc::new(Mutex::new(Vec::new()));
            let captured = calls.clone();
            let app = Router::new().fallback(post(
                move |uri: Uri, Json(body): Json<serde_json::Value>| {
                    let captured = captured.clone();
                    async move {
                        captured.lock().unwrap().push((uri.path().to_owned(), body));
                        if uri.path().ends_with("/responses") {
                            (
                                StatusCode::OK,
                                Json(json!({"error":null,"status":"completed","output":[]})),
                            )
                        } else {
                            (status, Json(json!({"error":"test"})))
                        }
                    }
                },
            ));
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let base = format!("http://{}/v1", listener.local_addr().unwrap());
            let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
            let rt = ProviderRuntime {
                provider: provider("openai_chat", &base),
                api_key: None,
                user_agent: String::new(),
            };
            let client = reqwest::Client::builder().no_proxy().build().unwrap();
            let result = detect_protocol(&client, &rt, "gpt-5").await;
            server.abort();
            let calls = calls.lock().unwrap();
            assert_eq!(calls[0].0, "/v1/chat/completions");
            assert_eq!(calls[0].1["stream"], false);
            assert_eq!(calls[0].1["max_completion_tokens"], 32);
            assert!(calls[0].1.get("temperature").is_none());
            if status == StatusCode::NOT_FOUND {
                assert_eq!(result.unwrap().0, "openai_responses");
                assert_eq!(calls.len(), 2);
                assert_eq!(calls[1].0, "/v1/responses");
            } else {
                assert!(result.is_err());
                assert_eq!(calls.len(), 1);
            }
        }
    }
    #[test]
    fn alternate_requires_protocol_evidence_and_never_retries_a_model_or_auth_error() {
        use crate::error::http_status_error;
        use reqwest::StatusCode;
        for (status, body, expected) in [
            (400, r#"{"error":{"code":"unsupported_endpoint"}}"#, true),
            (400, r#"{"error":{"code":"invalid_request_error"}}"#, false),
            (404, r#"{"error":{"code":"model_not_found"}}"#, false),
            (422, "invalid parameter", false),
            (401, "", false),
            (403, "", false),
            (429, "", false),
            (503, "", false),
        ] {
            assert_eq!(
                try_alternate(&http_status_error(
                    StatusCode::from_u16(status).unwrap(),
                    body
                )),
                expected
            );
        }
    }

    #[tokio::test]
    async fn declared_gateway_uses_the_planned_adapter_and_never_rewrites_model_aliases() {
        use axum::{
            http::{HeaderMap, Uri},
            routing::post,
            Json, Router,
        };
        use std::sync::{Arc, Mutex};
        let calls = Arc::new(Mutex::new(Vec::new()));
        let captured = calls.clone();
        let app = Router::new().fallback(post(
            move |uri: Uri, headers: HeaderMap, Json(body): Json<serde_json::Value>| {
                let calls = captured.clone();
                async move {
                    let path = uri.path().to_owned();
                    let response = if path.ends_with("/messages") {
                        json!({"content":[{"type":"text","text":"OK"}]})
                    } else {
                        json!({"candidates":[{"content":{"parts":[{"text":"OK"}]}}]})
                    };
                    calls.lock().unwrap().push((path, headers, body));
                    Json(response)
                }
            },
        ));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/tenant/v1", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let mut p = provider("openai_chat", &base);
        p.gateway_protocols = vec!["openai_chat".into(), "anthropic".into(), "gemini".into()];
        let rt = ProviderRuntime {
            provider: p,
            api_key: Some("fixture-key".into()),
            user_agent: String::new(),
        };
        let client = reqwest::Client::builder()
            .no_proxy()
            .redirect(super::super::http::redirect_policy())
            .build()
            .unwrap();
        for (id, protocol) in [
            ("anthropic/claude-alias", "anthropic"),
            ("models/gemini-custom", "gemini"),
        ] {
            let preview = endpoint_view(&rt.provider, id, None);
            assert_eq!(preview.protocol, protocol);
            assert_eq!(detect_protocol(&client, &rt, id).await.unwrap().0, protocol);
        }
        server.abort();
        let seen = calls.lock().unwrap();
        assert_eq!(seen.len(), 2);
        assert_eq!(seen[0].0, "/tenant/v1/messages");
        assert_eq!(seen[0].1["x-api-key"], "fixture-key");
        assert!(seen[0].1.get("authorization").is_none());
        assert_eq!(seen[0].2["model"], "anthropic/claude-alias");
        assert_eq!(seen[0].2["max_tokens"], 32);
        assert_eq!(seen[1].0, "/tenant/v1/models/gemini-custom:generateContent");
        assert_eq!(seen[1].1["x-goog-api-key"], "fixture-key");
        assert!(seen[1].1.get("x-api-key").is_none());
        assert_eq!(seen[1].2["generationConfig"]["maxOutputTokens"], 32);
    }
}
