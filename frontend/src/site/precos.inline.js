// Preços (RN-SIT-03, RF-PNL-06): o HTML não traz valor; busca o preço em vigor no app. Sem resposta válida nunca mostra número.
(function () {
  var area = document.querySelector("[data-precos]");
  if (!area) return;
  var aviso = document.getElementById("precos-falha");
  var real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  var pronto = false, vez = 0;
  function estado(nome) {
    area.querySelectorAll("[data-estado]").forEach(function (el) { el.hidden = el.getAttribute("data-estado") !== nome; });
    aviso.hidden = nome !== "falha";
  }
  function centavos(v, minimo) { return Number.isInteger(v) && v >= minimo; }
  function buscar() {
    var minha = ++vez;
    function falhar() { if (!pronto && minha === vez) estado("falha"); }
    estado("carregando");
    setTimeout(falhar, 10000); // a API pode estar acordando: o pedido segue e a resposta tardia ainda vale
    fetch(area.getAttribute("data-precos"), { credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !centavos(d.baseCents, 1) || !centavos(d.seatCents, 0)) return falhar();
        pronto = true;
        area.querySelectorAll("[data-valor]").forEach(function (el) { el.textContent = real.format(d[el.getAttribute("data-valor")] / 100); });
        estado("pronto");
      })
      .catch(falhar);
  }
  aviso.querySelector("button").addEventListener("click", function () { area.focus(); buscar(); });
  buscar();
})();
