#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let mut args = std::env::args_os().skip(1);
    match args.next().as_deref().and_then(|v| v.to_str()) {
        Some("--version") => println!("Basalt {}", env!("CARGO_PKG_VERSION")),
        Some("--inspect-extension") => {
            // Read manifests only: no app initialization, configuration changes or MCP transport.
            let args: Vec<_> = args.collect();
            let result = match args.as_slice() {
                [kind, path] if kind == "skill" => basalt_lib::skills::inspect(path.as_ref()),
                [kind, path] if kind == "plugin" => basalt_lib::plugins::inspect(path.as_ref()),
                _ => {
                    eprintln!("Usage: Basalt --inspect-extension skill|plugin PATH");
                    std::process::exit(2);
                }
            };
            match result {
                Ok(preview) => println!("{}", serde_json::json!(preview)),
                Err(e) => {
                    eprintln!("{e}");
                    std::process::exit(1);
                }
            }
        }
        Some("--explain-gateway") => {
            // A dry run for people configuring a gateway: no app state, stored key, or network.
            let args: Vec<_> = args.map(|s| s.to_string_lossy().into_owned()).collect();
            if let Err(detail) = explain(&args) {
                eprintln!("{detail}");
                std::process::exit(2);
            }
        }
        _ => basalt_lib::run(),
    }
}

fn explain(args: &[String]) -> Result<(), &'static str> {
    use basalt_lib::providers::routing;
    let [model, default, extra @ ..] = args else {
        return Err(
            "Usage: Basalt --explain-gateway MODEL DEFAULT_PROTOCOL [ADDITIONAL_PROTOCOL ...]",
        );
    };
    let mut declared = vec![default.clone()];
    declared.extend_from_slice(extra);
    if model.trim().is_empty()
        || model.chars().count() > 200
        || !routing::valid_contract(default, &declared)
    {
        return Err("Provide a model ID, a Chat/Responses default and distinct supported gateway protocols.");
    }
    let plan = routing::plan(default, &declared, false, model, None, None);
    println!(
        "{}",
        serde_json::json!({
            "model": model, "protocol": plan.protocol, "reason":plan.reason,
            "requestPath": routing::path(&plan.protocol, model, true), "probeProtocols":plan.probes,
            "verified":false
        })
    );
    Ok(())
}
