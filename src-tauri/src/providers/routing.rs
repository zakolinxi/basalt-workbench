//! Basalt's local endpoint planner. No keys, network, database, or request bodies.
//! A model family is a preference; it is never permission to use a new origin or adapter.
const CHAT: &str = "openai_chat";
const RESP: &str = "openai_responses";
const MESSAGES: &str = "anthropic";
const GEMINI: &str = "gemini";

pub fn openai(p: &str) -> bool {
    matches!(p, CHAT | RESP)
}
pub fn valid_contract(default: &str, declared: &[String]) -> bool {
    declared.is_empty()
        || (openai(default)
            && declared.len() <= 4
            && declared.iter().any(|p| p == default)
            && declared.iter().enumerate().all(|(i, p)| {
                matches!(p.as_str(), CHAT | RESP | MESSAGES | GEMINI) && !declared[..i].contains(p)
            }))
}
pub fn permits(default: &str, declared: &[String], p: &str) -> bool {
    if !declared.is_empty() && valid_contract(default, declared) {
        return declared.iter().any(|d| d == p);
    }
    default == p || (declared.is_empty() && openai(default) && openai(p))
}

pub fn gemini_id(model: &str) -> Option<&str> {
    let id = model.trim().strip_prefix("models/").unwrap_or(model.trim());
    (!id.is_empty()
        && id != "."
        && id != ".."
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.')))
    .then_some(id)
}
fn name(id: &str, stem: &str) -> bool {
    id.strip_prefix(stem).is_some_and(|suffix| {
        suffix.is_empty()
            || suffix.starts_with('-')
            || suffix
                .strip_prefix('.')
                .is_some_and(|s| s.starts_with(|c: char| c.is_ascii_digit()))
    })
}
/// Only recognized owner/name pairs are classified. Never strip a namespace on the wire.
fn family(model: &str) -> Option<&'static str> {
    let lower = model.trim().to_ascii_lowercase();
    let (owner, id) = lower.split_once('/').unwrap_or(("", lower.as_str()));
    if lower.starts_with('/')
        || id.contains('/')
        || id.is_empty()
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'.' | b'_'))
    {
        return None;
    }
    if matches!(owner, "" | "openai") {
        if ["gpt-5", "gpt-6", "o1", "o3", "o4", "codex-mini"]
            .iter()
            .any(|s| name(id, s))
        {
            return Some(RESP);
        }
        if ["gpt-4", "gpt-4o", "gpt-3.5"].iter().any(|s| name(id, s)) {
            return Some(CHAT);
        }
    }
    if matches!(owner, "" | "anthropic") && name(id, "claude") {
        return Some(MESSAGES);
    }
    if matches!(owner, "" | "models" | "google") && name(id, "gemini") {
        return Some(GEMINI);
    }
    if [
        ("deepseek", "deepseek"),
        ("qwen", "qwen"),
        ("moonshotai", "kimi"),
        ("x-ai", "grok"),
        ("z-ai", "glm"),
        ("minimax", "minimax"),
    ]
    .iter()
    .any(|(ns, stem)| {
        (owner.is_empty() || owner == *ns)
            && (name(id, stem)
                || (*stem == "qwen"
                    && id
                        .strip_prefix("qwen")
                        .is_some_and(|s| s.starts_with(|c: char| c.is_ascii_digit()))))
    }) {
        return Some(CHAT);
    }
    None
}

pub fn prefers_responses(model: &str) -> bool {
    family(model) == Some(RESP)
}

pub struct Plan {
    pub protocol: String,
    pub selection: &'static str,
    pub reason: &'static str,
    pub preferred: Option<&'static str>,
    pub probes: Vec<String>,
}
/// `measured` must belong to this provider/model and represent a successful measured request.
pub fn plan(
    default: &str,
    declared: &[String],
    official_openai: bool,
    model: &str,
    pin: Option<&str>,
    measured: Option<&str>,
) -> Plan {
    let mixed = !declared.is_empty() && valid_contract(default, declared);
    let preferred = family(model);
    let usable =
        |p: &str| permits(default, declared, p) && (p != GEMINI || gemini_id(model).is_some());
    let official = official_openai && openai(default) && !model.contains('/');
    let hint = preferred.filter(|p| usable(p) && (mixed || (official && *p == RESP)));
    let pinned = pin.filter(|p| usable(p));
    let first = pinned.or(hint).unwrap_or(default);
    if !usable(first) {
        return Plan {
            protocol: default.into(),
            selection: "configured",
            reason: "invalid_model_path",
            preferred,
            probes: Vec::new(),
        };
    }
    let mut probes = vec![first.to_owned()];
    if pinned.is_none() {
        let alternate = if first != default {
            Some(default)
        } else {
            match first {
                CHAT => Some(RESP),
                RESP => Some(CHAT),
                _ => None,
            }
        };
        if let Some(p) = alternate.filter(|p| usable(p)) {
            probes.push(p.into());
        }
    }
    let (protocol, selection, reason) = if let Some(p) = pinned {
        (p, "pinned", "model_pin")
    } else if let Some(p) = measured.filter(|p| usable(p)) {
        (p, "detected", "verified_endpoint")
    } else if let Some(p) = hint {
        (
            p,
            "recommended",
            if mixed {
                "declared_family"
            } else {
                "official_family"
            },
        )
    } else {
        (
            default,
            "configured",
            if mixed && preferred.is_none() {
                "unknown_model"
            } else if mixed {
                "family_unavailable"
            } else {
                "provider_default"
            },
        )
    };
    Plan {
        protocol: protocol.into(),
        selection,
        reason,
        preferred,
        probes,
    }
}

pub fn path(protocol: &str, model: &str, stream: bool) -> Option<String> {
    Some(match protocol {
        CHAT => "chat/completions".into(),
        RESP => "responses".into(),
        MESSAGES => "messages".into(),
        "ollama" => "api/chat".into(),
        GEMINI => format!(
            "models/{}:{}",
            gemini_id(model)?,
            if stream {
                "streamGenerateContent?alt=sse"
            } else {
                "generateContent"
            }
        ),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn all() -> Vec<String> {
        [CHAT, RESP, MESSAGES, GEMINI].map(String::from).to_vec()
    }
    #[test]
    fn declared_contract_uses_family_not_substrings() {
        for (id, p) in [
            ("gpt-5.1-codex", RESP),
            ("openai/o3-mini", RESP),
            ("anthropic/claude-sonnet-4", MESSAGES),
            ("models/gemini-2.5-flash", GEMINI),
            ("deepseek/deepseek-chat", CHAT),
            ("qwen3.5", CHAT),
        ] {
            let r = plan(CHAT, &all(), false, id, None, None);
            assert_eq!((r.protocol.as_str(), r.reason), (p, "declared_family"));
            assert!(r.probes.len() <= 2);
        }
        for id in [
            "custom-gpt-5",
            "vendor/claude-test",
            "my/gemini",
            "o10",
            "gpt-50",
            "one",
            "x/anthropic/claude-x",
        ] {
            assert_eq!(
                plan(CHAT, &all(), false, id, None, None).reason,
                "unknown_model"
            );
        }
    }
    #[test]
    fn legacy_and_native_providers_stay_isolated() {
        assert_eq!(
            plan(CHAT, &[], false, "claude-opus", None, None).protocol,
            CHAT
        );
        assert_eq!(plan(CHAT, &[], true, "gpt-5.2", None, None).protocol, RESP);
        for p in [GEMINI, MESSAGES, "ollama"] {
            assert_eq!(
                plan(p, &[], false, "gpt-5", Some(RESP), Some(CHAT)).probes,
                vec![p]
            );
        }
    }
    #[test]
    fn pin_and_evidence_never_expand_allowed_protocols() {
        let r = plan(
            CHAT,
            &all(),
            false,
            "claude-opus",
            Some(RESP),
            Some(MESSAGES),
        );
        assert_eq!(r.probes, vec![RESP]);
        assert_eq!(r.selection, "pinned");
        let r = plan(CHAT, &all(), false, "claude-opus", None, Some(CHAT));
        assert_eq!(r.protocol, CHAT);
        assert_eq!(r.selection, "detected");
        assert_eq!(r.probes, vec![MESSAGES, CHAT]);
        let r = plan(
            CHAT,
            &[CHAT.into()],
            false,
            "claude-opus",
            Some(MESSAGES),
            Some(RESP),
        );
        assert_eq!(r.reason, "family_unavailable");
        assert_eq!(r.probes, vec![CHAT]);
        assert!(!valid_contract(CHAT, &[MESSAGES.into()]));
        assert!(!valid_contract(CHAT, &[CHAT.into(), CHAT.into()]));
        assert!(!valid_contract(MESSAGES, &all()));
    }
    #[test]
    fn gemini_safe_paths_preserve_alias_identity() {
        let invalid = plan(GEMINI, &[], false, "google/gemini-aliased", None, None);
        assert_eq!(invalid.reason, "invalid_model_path");
        assert!(invalid.probes.is_empty());
        assert_eq!(
            plan(CHAT, &all(), false, "/gpt-5", None, None).reason,
            "unknown_model"
        );
        assert_eq!(
            path(GEMINI, "models/gemini-test", true).as_deref(),
            Some("models/gemini-test:streamGenerateContent?alt=sse")
        );
        for id in [
            "google/gemini-x",
            "a/b",
            "../x",
            "..",
            "models/models/x",
            "a?key=b",
        ] {
            assert!(path(GEMINI, id, false).is_none());
        }
        assert_eq!(
            plan(CHAT, &all(), false, "google/gemini-x", None, None).reason,
            "family_unavailable"
        );
    }
}
