import { useEffect, useRef, useState } from "react";
import { Route } from "lucide-react";
import { api, errorMessage } from "../../lib/api";
import { providerProtocolLabel } from "../../lib/format";
import { gatewayProtocols, routeExplanation } from "../../lib/gatewayRouting";
import type { ModelEndpointView } from "../../lib/types";
import { Button, Input, Switch } from "../../components/ui";

export function RouteEvidence({ route }: { route: ModelEndpointView }) {
  return (
    <div className="gateway-evidence">
      {route.requestPath && (
        <code data-i18n-skip="true">POST /{route.requestPath}</code>
      )}
      <span>{routeExplanation(route)}</span>
      {!!route.probeProtocols?.length && (
        <small>
          <span>手动检测顺序</span>：
          {route.probeProtocols.map(providerProtocolLabel).join(" → ")}
        </small>
      )}
    </div>
  );
}
export function GatewayRouting({
  configured,
  declared,
  onChange,
  providerId,
  saved,
  initialModel,
}: {
  configured: string;
  declared: string[];
  onChange: (p: string[]) => void;
  providerId?: string;
  saved: boolean;
  initialModel: string;
}) {
  const [model, setModel] = useState(initialModel),
    [route, setRoute] = useState<ModelEndpointView | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const serial = useRef(0);
  const enabled = declared.length > 0;
  useEffect(() => {
    serial.current++;
    setRoute(null);
    setError("");
    setBusy(false);
    return () => {
      serial.current++;
    };
  }, [providerId, configured, declared.join(","), saved, model]);
  const preview = async () => {
    if (!providerId || !model.trim() || !saved || busy) return;
    const seq = ++serial.current;
    setRoute(null);
    setError("");
    setBusy(true);
    try {
      const rows = await api.providerEndpoints(providerId, model.trim());
      if (seq === serial.current) {
        const found = rows.find((r) => r.model === model.trim());
        if (found) setRoute(found);
        else setError("未取得路由计划。");
      }
    } catch (e) {
      if (seq === serial.current) setError(errorMessage(e));
    } finally {
      if (seq === serial.current) setBusy(false);
    }
  };
  return (
    <section className="form-section gateway-policy">
      <div className="form-section-head">
        <Route size={14} />
        多协议网关{" "}
        <span className="right">
          <Switch
            label="启用按模型家族路由"
            checked={enabled}
            onChange={(v) => onChange(v ? [configured] : [])}
          />
        </span>
      </div>
      <div className="form-section-body">
        <p>
          只勾选同一 Base URL 和密钥实际支持的接口。关闭后沿用原有兼容策略。
        </p>
        {enabled && (
          <>
            <div
              className="gateway-options"
              role="group"
              aria-label="网关支持的接口"
            >
              {gatewayProtocols.map((p) => (
                <label key={p}>
                  <input
                    type="checkbox"
                    checked={configured === p || declared.includes(p)}
                    disabled={p === configured}
                    onChange={(e) =>
                      onChange(
                        gatewayProtocols.filter(
                          (x) =>
                            x === configured ||
                            (x === p ? e.target.checked : declared.includes(x)),
                        ),
                      )
                    }
                  />
                  <span>{providerProtocolLabel(p)}</span>
                  {p === configured && <small>默认</small>}
                </label>
              ))}
            </div>
            <p>
              不改写模型
              ID，不切换主机。移除协议会解除对应模型的固定接口，保存后生效。
            </p>
          </>
        )}
        <details>
          <summary>预览模型路由</summary>
          <p>仅计算已保存配置的路由，不请求模型服务，也不验证可用性。</p>
          <div className="gateway-preview">
            <Input
              aria-label="预览模型 ID"
              value={model}
              placeholder="模型 ID"
              onChange={(e) => setModel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void preview();
                }
              }}
            />
            <Button
              disabled={!saved || !model.trim()}
              loading={busy}
              onClick={() => void preview()}
            >
              预览路由
            </Button>
          </div>
          {!saved && <small>先保存供应商配置。</small>}
          <div role="status">
            {error ||
              (route && (
                <>
                  <strong>{providerProtocolLabel(route.protocol)}</strong>
                  <RouteEvidence route={route} />
                </>
              ))}
          </div>
        </details>
      </div>
    </section>
  );
}
