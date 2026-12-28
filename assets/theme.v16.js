/* Tema y tamaño antes del primer pintado: sin flash. */
(function () {
  try {
    var t = localStorage.getItem("tasas-ve-theme");
    if (t !== "light" && t !== "dark")
      t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.dataset.theme = t;
    var f = localStorage.getItem("tasas-ve-font");
    if (f === "s" || f === "m" || f === "l") document.documentElement.dataset.font = f;
    var meta = document.getElementById("theme-color");
    if (meta) meta.content = t === "dark" ? "#23241f" : "#0b4f3a";
  } catch (e) {}
})();
