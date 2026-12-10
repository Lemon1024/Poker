/* Run before page initialization, including on return from the back/forward cache. */
(()=>{
  "use strict";
  const destination=new URL("../full-backup.html",document.currentScript.src);
  const pending=()=>{
    try{return localStorage.getItem("river-notes.restore.pending")||globalThis.RiverHistory?.restorePending?.();}
    catch{return false;}
  };
  function redirect(){
    window.stop();location.replace(destination.href);
  }
  function guard(){
    if(pending()){redirect();return;}
    navigator.locks?.request("river-notes.restore",{mode:"shared",ifAvailable:true},held=>{
      if(!held||pending()){redirect();return;}
      return new Promise(resolve=>addEventListener("pagehide",resolve,{once:true}));
    });
  }
  guard();
  addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
})();

(() => {
  "use strict";
  const nav = document.querySelector("[data-product-nav]");
  if (!nav) return;
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      document.body.style.setProperty("--nav-height", nav.offsetHeight + "px");
    }).observe(nav);
  }
  // WebView adjustResize keeps the focused field above the IME, but does not
  // account for our fixed navigation or the current decision dock.
  function revealField() {
    const field = document.activeElement;
    if (!field?.matches(".poker-app input:is([type=number],[type=text],[type=search])")) return;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop || 0;
    let bottom = top + (viewport?.height || innerHeight);
    for (const bar of [nav, document.querySelector(".dock")]) {
      if (!bar || bar.contains(field) || !bar.offsetHeight || getComputedStyle(bar).position !== "fixed") continue;
      bottom = Math.min(bottom, bar.getBoundingClientRect().top);
    }
    const box = field.getBoundingClientRect();
    if (box.bottom > bottom - 12 || box.top < top + 12) field.scrollIntoView({block:"center",behavior:"instant"});
  }
  const onResize = () => requestAnimationFrame(revealField);
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
  const entries = [
    ["home", "首页", "index.html", "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9"],
    ["gto", "GTO", "preflop/index.html", "M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18"],
    ["profile", "我的", "profile/index.html", "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"]
  ];
  const svgNamespace = "http://www.w3.org/2000/svg";
  for (const [id, label, path, drawing] of entries) {
    const link = document.createElement("a");
    link.href = (nav.dataset.root || "") + path;
    if (document.body.dataset.page === id) {
      link.setAttribute("aria-current", "page");
      if (location.pathname === new URL(link.href).pathname) {
        link.addEventListener("click", event => {
          if (!event.ctrlKey && !event.metaKey && !event.shiftKey) event.preventDefault();
        });
      }
    }
    const icon = document.createElementNS(svgNamespace, "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(svgNamespace, "path");
    shape.setAttribute("d", drawing);
    icon.append(shape);
    const text = document.createElement("span");
    text.textContent = label;
    link.append(icon, text);
    nav.append(link);
  }
})();

// Keep keyboard focus on the controls when a scrollable modal reaches either end.
document.addEventListener("keydown",event=>{
  if(event.key!=="Tab"||event.defaultPrevented)return;
  const modal=document.querySelector("dialog:modal");
  if(!modal)return;
  const controls=[...modal.querySelectorAll("button,a[href],input,textarea,select,summary,[tabindex]")]
    .filter(control=>{
      if(control.tabIndex<0||control.matches(":disabled")||!control.getClientRects().length||!control.checkVisibility())return false;
      const closed=control.closest("details:not([open])");
      return !closed||control===closed.querySelector(":scope > summary");
    });
  if(!controls.length)return;
  const first=controls[0],last=controls.at(-1),focused=document.activeElement;
  if(focused===modal||!modal.contains(focused)||event.shiftKey&&focused===first||!event.shiftKey&&focused===last){
    event.preventDefault();
    (event.shiftKey?last:first).focus();
  }
});

// Read both stores independently. A failed read must never look like zero progress.
function watchPractice(render) {
  const status = document.getElementById("progress-status");
  const retry = document.getElementById("progress-retry");
  let revision = 0;
  async function refresh() {
    const request = ++revision;
    const old = TrainingSession.read(undefined,{persistMigration:false});
    const teaching = TrainingSession.isUnavailable(old) ? null : old;
    const scenario = await ScenarioState.read().catch(() => null);
    if (request !== revision) return;
    const errors = [];
    if (!teaching) errors.push("翻前练习");
    if (!scenario) errors.push("场景特训");
    status.textContent = errors.length ? errors.join("、") + "进度暂时无法读取，记录已保留。" : "";
    retry.hidden = !errors.length;
    render(teaching, scenario);
  }
  retry.onclick = refresh;
  window.addEventListener("pageshow", refresh);
  window.addEventListener("focus", refresh);
  window.addEventListener("storage", event => { if (event.key === TrainingSession.key) refresh(); });
  refresh();
}
