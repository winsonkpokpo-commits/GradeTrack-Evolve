export const SIGNAL = "installation-gradetrack";

/** Exécuté avant React : l'invitation peut arriver avant que la page soit prête. */
export const scriptInstallation = (production: boolean) =>
  `addEventListener("beforeinstallprompt",e=>{e.preventDefault();window.invitationInstallation=e;dispatchEvent(new Event("${SIGNAL}"))});` +
  `addEventListener("appinstalled",()=>{window.invitationInstallation=undefined;dispatchEvent(new Event("${SIGNAL}"))});` +
  (production
    ? `if("serviceWorker"in navigator)addEventListener("load",()=>{navigator.serviceWorker.register("/sw.js").catch(()=>{})});`
    : "");
