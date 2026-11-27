/*
 * Botão do chat do Jett para a loja virtual.
 * Uso: <script src="https://<endereço do Jett>/jett-chat.js?loja=<identificador>" async></script>
 * Abre o chat público da loja (/chat/<identificador>) numa janela flutuante. Sem cookies, sem rastreamento.
 */
(function () {
  if (window.__jettChat) return;
  window.__jettChat = true;
  var me = document.currentScript || (function () {
    var s = document.getElementsByTagName("script");
    for (var i = s.length - 1; i >= 0; i--) if (/jett-chat\.js/.test(s[i].src)) return s[i];
    return null;
  })();
  if (!me) return;
  var src = new URL(me.src);
  var loja = src.searchParams.get("loja");
  if (!loja || !/^[a-z0-9-]{2,80}$/.test(loja)) return;
  var chatUrl = src.origin + "/chat/" + encodeURIComponent(loja);
  var blue = "#2E9CDE";

  var btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", "Abrir atendimento");
  btn.setAttribute("aria-expanded", "false");
  btn.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:" + blue + ";color:#0E2A47;box-shadow:0 6px 20px rgba(14,42,71,.25);display:flex;align-items:center;justify-content:center";
  btn.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

  var box = document.createElement("div");
  box.style.cssText = "position:fixed;right:20px;bottom:88px;z-index:2147483000;width:min(400px,calc(100vw - 40px));height:min(620px,calc(100vh - 120px));border-radius:16px;overflow:hidden;box-shadow:0 12px 40px rgba(14,42,71,.3);background:#fff;display:none";
  var frame = null;

  btn.addEventListener("click", function () {
    var open = box.style.display === "none";
    if (open && !frame) {
      frame = document.createElement("iframe");
      frame.src = chatUrl;
      frame.title = "Atendimento";
      frame.style.cssText = "width:100%;height:100%;border:0";
      box.appendChild(frame);
    }
    box.style.display = open ? "block" : "none";
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "Fechar atendimento" : "Abrir atendimento");
  });

  function mount() {
    document.body.appendChild(box);
    document.body.appendChild(btn);
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
