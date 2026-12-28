declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
    snapestryWifi?: boolean;
  }
}
export const native = !!window.ReactNativeWebView;
export function post(payload: object) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(payload));
}
window.addEventListener("wifi", (ev) => {
  window.snapestryWifi = (ev as CustomEvent<boolean>).detail;
});
