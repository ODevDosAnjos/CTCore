// Conferir recibo: valida o código e vai para /recibo/<código> (a tela do resultado é do app). Sem dependência.
(function () {
  var form = document.getElementById("recibo-form");
  if (!form) return;
  var campo = form.elements.codigo;
  var erro = document.getElementById("recibo-erro");
  var vazio = erro.getAttribute("data-vazio");
  var formato = erro.getAttribute("data-formato");
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var codigo = campo.value.trim().toUpperCase();
    var msg = !codigo ? vazio : /^[A-Z0-9]{4}(-?[A-Z0-9]{4}){1,3}$/.test(codigo) ? "" : formato;
    erro.textContent = msg;
    erro.hidden = !msg;
    campo.setAttribute("aria-invalid", msg ? "true" : "false");
    if (msg) campo.focus();
    else location.assign("/recibo/" + encodeURIComponent(codigo));
  });
})();
