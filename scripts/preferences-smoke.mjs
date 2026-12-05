import { smoke } from "./lib/browser-smoke.mjs";
await smoke(
  `
import React from 'react'; import {createRoot} from 'react-dom/client'; import './src/styles.css'; import {SettingsView} from './src/views/SettingsView'; import {Rail} from './src/components/Rail'; import {useAppStore as store} from './src/lib/store'; import {api} from './src/lib/api';
const data=structuredClone(store.getState().settings); let server=data,fail=false,saves=0,polls=0;
api.settingsGet=async()=>structuredClone(server); api.settingsSet=async s=>{saves++; if(fail)throw Error('offline-test');return server=structuredClone(s)};
const remote={enabled:false,running:false,port:7717,address:'',code:'',clients:0,error:null};api.remoteStatus=async()=>{polls++;return remote};
store.setState({view:'settings',appVersion:'0.3.1'});
document.documentElement.dataset.theme='dark';document.documentElement.dataset.palette='basalt';
createRoot(document.getElementById('root')).render(<div className="app-shell"><Rail/><div className="app-body"><SettingsView/></div></div>);
const wait=(n=75)=>new Promise(r=>setTimeout(r,n)); const el=s=>document.querySelector(s); const all=s=>[...document.querySelectorAll(s)];
function assert(v,msg){if(!v)throw Error(msg)}function input(e,v){Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))}
async function click(s,text){const e=text ? all(s).find(x=>x.textContent.includes(text)) : el(s);assert(e,'missing '+(text||s));e.click();await wait()}
async function test(){await wait();assert(!el('.pref-save-actions .primary')||el('.pref-save-actions .primary').disabled,'initial save enabled');let width=innerWidth; const bounds=el('.pref-savebar').getBoundingClientRect();assert(bounds.left>=0&&bounds.right<=width+1&&bounds.bottom<=innerHeight+1,'save bar overflow');assert(el('.pref-scroll').scrollWidth<=el('.pref-scroll').clientWidth+1,'document overflow');
await click('.pref-theme','浅色');await click('.pref-color-choice','雾蓝');assert(el('.palette-sample').dataset.palette==='ocean'&&el('.palette-sample').dataset.theme==='light'&&server.palette!=='ocean','draft preview leaked');await click('.pref-nav-items button','Agent');await click('.pref-permission','完全访问');assert(!server.autoApproveCommands&&server.theme==='dark'&&saves===0,'draft leaked');
window.dispatchEvent(new KeyboardEvent('keydown',{key:'f',ctrlKey:true,bubbles:true}));assert(document.activeElement===el('.pref-search input'),'find shortcut');input(el('.pref-search input'),'429');await wait();assert(all('.pref-results button').length===1,'search result count');await click('.pref-results button','重试策略');assert(document.activeElement.id==='pref-retry','search did not focus target');
fail=true; window.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true}));await wait();assert(el('.pref-state').textContent.includes('offline-test')&&saves===1,'save failure not visible');fail=false;await click('.pref-save-actions .primary');assert(server.theme==='light'&&server.autoApproveCommands&&saves===2&&el('.pref-save-actions .primary').disabled,'retry failed');
await click('.pref-nav-items button','外观');await click('.pref-theme','深色');await click('.pref-save-actions button','撤销更改');assert(el('.pref-theme[aria-pressed=true]').textContent.includes('浅色')&&saves===2,'discard failed');
// Simulate only the desktop feature gate and RPC surface for the LAN section.
window.__TAURI_INTERNALS__={};await click('.pref-nav-items button','手机连接');const port=el('input[aria-label="监听端口"]');assert(port,'port field missing');input(port,'18888');await wait(5200);assert(polls>=2&&port.value==='18888','status polling reset typed port');input(port,'80');await wait();assert(el('[role="switch"]').disabled,'invalid port can enable gateway');
return 'PASS '+width+'x'+innerHeight}
if(location.search.includes('test'))test().then(x=>parent.postMessage(x,location.origin)).catch(e=>parent.postMessage('FAIL: '+e.message,location.origin));
`,
  "Settings",
  ["settings-center.png", "settings-mobile.png"],
);
