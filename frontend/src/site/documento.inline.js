// Termos e privacidade (RF-PNL-07): a página vem pronta com a versão 1; se o painel publicou outra, troca a versão e as seções. API fora do ar: fica como está.
(function () {
  var artigo = document.querySelector("article[data-documento]");
  if (!artigo || !window.fetch) return;
  fetch(artigo.getAttribute("data-documento"), { credentials: "omit" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !(d.version > 1) || typeof d.body !== "string") return;
      var data = d.publishedAt ? new Date(d.publishedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
      artigo.querySelector("[data-versao]").textContent = artigo.getAttribute("data-modelo").replace("{v}", d.version).replace("{d}", data);
      artigo.querySelectorAll("section").forEach(function (s) { s.remove(); });
      var secao = null;
      d.body.split(/\n\s*\n/).forEach(function (bloco) {
        var titulo = bloco.indexOf("## ") === 0;
        if (titulo || !secao) {
          secao = artigo.appendChild(document.createElement("section"));
          secao.className = "mt-8";
        }
        var el = secao.appendChild(document.createElement(titulo ? "h2" : "p"));
        el.className = titulo ? "text-2xl" : "mt-2 whitespace-pre-line";
        el.textContent = titulo ? bloco.slice(3) : bloco;
      });
    })
    .catch(function () {});
})();
