use std::time::Duration;

use reqwest::header::{HeaderName, HeaderValue};
use reqwest::{Client, RequestBuilder, Response};

use crate::error::{http_status_error, AppError, AppResult};

use super::ProviderRuntime;

const FORBIDDEN_HEADERS: [&str; 7] = [
    "host",
    "content-length",
    "transfer-encoding",
    "connection",
    "authorization",
    "x-api-key",
    "x-goog-api-key",
];

/// Custom auth headers must not follow a redirect to another tenant's origin (including a new port).
pub fn redirect_policy() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() < 5 && attempt.previous().first().is_some_and(|first| {
            first.origin() == attempt.url().origin() && attempt.url().username().is_empty() && attempt.url().password().is_none()
        }) { attempt.follow() } else { attempt.stop() }
    })
}

/// A missing or malformed catalog is not an empty catalog. Retain support for
/// OpenAI-compatible gateways that return the array without a data envelope.
pub fn catalog_items<'a>(value: &'a serde_json::Value, field: &str, allow_array: bool) -> AppResult<&'a [serde_json::Value]> {
    if value.get("error").is_some_and(|e| !e.is_null()) {
        return Err(AppError::ProtocolMismatch("模型目录"));
    }
    let items = value.get(field).and_then(|v| v.as_array())
        .or_else(|| if allow_array { value.as_array() } else { None })
        .ok_or(AppError::ProtocolMismatch("模型目录"))?;
    let id_field = if field == "models" { "name" } else { "id" };
    if !items.is_empty() && !items.iter().any(|item| {
        item.get(id_field).and_then(|id| id.as_str()).is_some_and(|id| !id.trim().is_empty())
    }) {
        return Err(AppError::ProtocolMismatch("模型目录"));
    }
    Ok(items.as_slice())
}

/// Validate the envelope, not text length: reasoning-only and tool-only replies are valid.
pub fn validate_chat_response(protocol: &'static str, value: &serde_json::Value) -> AppResult<()> {
    if let Some(error) = value.get("error").filter(|v| !v.is_null()) {
        return Err(AppError::msg(format!("供应商返回错误：{error}")));
    }
    let valid = match protocol {
        "openai_chat" => value.pointer("/choices/0/message").is_some_and(|v| v.is_object()),
        "openai_responses" => {
            if matches!(value["status"].as_str(), Some("failed" | "cancelled")) {
                return Err(AppError::msg("Responses 请求失败或被取消"));
            }
            value["output"].is_array()
        }
        "anthropic" => value["content"].is_array(),
        "gemini" => {
            if let Some(reason) = value.pointer("/promptFeedback/blockReason").and_then(|v| v.as_str()) {
                return Err(AppError::msg(format!("Gemini 拒绝了该提示：{reason}")));
            }
            value.pointer("/candidates/0").is_some_and(|v| v.is_object())
        }
        "ollama" => value["message"].is_object(),
        _ => false,
    };
    if valid { Ok(()) } else { Err(AppError::ProtocolMismatch(protocol)) }
}

pub fn join_url(base: &str, suffix: &str) -> AppResult<String> {
    let base = base.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err(AppError::msg("未配置 Base URL"));
    }
    let joined = if suffix.is_empty() {
        base.to_string()
    } else {
        format!("{}/{}", base, suffix.trim_start_matches('/'))
    };
    let parsed = url::Url::parse(&joined)
        .map_err(|e| AppError::msg(format!("Base URL 无效：{e}")))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(AppError::msg("Base URL 必须使用 http 或 https"));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(AppError::msg("Base URL 不能包含用户名或密码"));
    }
    Ok(joined)
}

pub fn request(
    client: &Client,
    method: reqwest::Method,
    url: &str,
    rt: &ProviderRuntime,
) -> RequestBuilder {
    let mut builder = client
        .request(method, url)
        .timeout(Duration::from_secs(rt.provider.timeout_secs.clamp(5, 600)));
    let mut has_custom_ua = false;
    if let Some(headers) = rt.provider.headers.as_object() {
        for (key, value) in headers {
            let lower = key.to_ascii_lowercase();
            if FORBIDDEN_HEADERS.contains(&lower.as_str()) {
                continue;
            }
            let Some(value) = value.as_str() else { continue };
            if value.contains('\r') || value.contains('\n') {
                continue;
            }
            if lower == "user-agent" {
                has_custom_ua = true;
            }
            if let (Ok(name), Ok(value)) = (
                HeaderName::from_bytes(key.as_bytes()),
                HeaderValue::from_str(value),
            ) {
                builder = builder.header(name, value);
            }
        }
    }
    if !has_custom_ua {
        if let Ok(value) = HeaderValue::from_str(rt.user_agent.trim()) {
            if !rt.user_agent.trim().is_empty() {
                builder = builder.header(reqwest::header::USER_AGENT, value);
            }
        }
    }
    builder
}

pub fn with_bearer(mut builder: RequestBuilder, rt: &ProviderRuntime) -> RequestBuilder {
    if let Some(key) = rt.api_key.as_deref().filter(|k| !k.trim().is_empty()) {
        builder = builder.bearer_auth(key);
    }
    builder
}

pub async fn ensure_ok(response: Response) -> AppResult<Response> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let body = response.text().await.unwrap_or_default();
    Err(http_status_error(status, &body))
}

pub fn merge_params(mut body: serde_json::Value, rt: &ProviderRuntime) -> serde_json::Value {
    if let (Some(target), Some(params)) = (body.as_object_mut(), rt.provider.params.as_object()) {
        for (key, value) in params {
            if matches!(
                key.as_str(),
                "model" | "messages" | "input" | "contents" | "stream" | "tools"
            ) {
                continue;
            }
            target.insert(key.clone(), value.clone());
        }
    }
    body
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_the_protocol_envelope_not_the_presence_of_text() {
        use serde_json::json;
        for (protocol, value) in [
            ("openai_chat", json!({"choices":[{"message":{"content":null}}]})),
            ("openai_responses", json!({"output":[], "error":null})),
            ("anthropic", json!({"content":[]})),
            ("gemini", json!({"candidates":[{"finishReason":"MAX_TOKENS"}]})),
            ("ollama", json!({"message":{"content":"OK"}})),
        ] {
            assert!(validate_chat_response(protocol, &value).is_ok());
            assert!(matches!(validate_chat_response(protocol, &json!({"ok":true})), Err(AppError::ProtocolMismatch(_))));
        }
        assert!(validate_chat_response("openai_responses", &json!({"output":[], "error":{"message":"denied"}})).is_err());
    }

    #[test]
    fn catalog_requires_the_protocols_list_envelope() {
        use serde_json::json;
        assert!(catalog_items(&json!({"data":[]}), "data", true).unwrap().is_empty());
        assert_eq!(catalog_items(&json!([{"id":"x"}]), "data", true).unwrap().len(), 1);
        assert!(catalog_items(&json!([]), "models", false).is_err());
        assert!(catalog_items(&json!({"models":[{"x":1}]}), "models", false).is_err());
        assert!(catalog_items(&json!({"ok":true}), "data", true).is_err());
        assert!(catalog_items(&json!({"data":[],"error":"denied"}), "data", true).is_err());
    }

    #[test]
    fn joins_urls_without_duplicate_slashes() {
        assert_eq!(
            join_url("https://api.openai.com/v1/", "/models").unwrap(),
            "https://api.openai.com/v1/models"
        );
        assert!(join_url("", "models").is_err());
        assert!(join_url("ftp://x", "models").is_err());
    }
    #[tokio::test]
    async fn provider_redirects_stop_at_origin_boundary() {
        use axum::{routing::get,response::Redirect,Router};
        let other = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let location = format!("http://{}/outside", other.local_addr().unwrap());
        let outside=tokio::spawn(async move {axum::serve(other,Router::new().route("/outside",get(||async{"unexpected"}))).await.unwrap()});
        let listener=tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url=format!("http://{}/first",listener.local_addr().unwrap());
        let app=Router::new().route("/first",get(||async{Redirect::temporary("/same")})).route("/same",get(move ||async move{Redirect::temporary(&location)}));
        let server=tokio::spawn(async move{axum::serve(listener,app).await.unwrap()});
        let client=reqwest::Client::builder().no_proxy().redirect(redirect_policy()).build().unwrap();
        let reply=client.get(url).header("x-goog-api-key","fixture").send().await.unwrap();
        assert_eq!(reply.status(), reqwest::StatusCode::TEMPORARY_REDIRECT);assert_eq!(reply.url().path(),"/same");
        server.abort();outside.abort();
    }

}
