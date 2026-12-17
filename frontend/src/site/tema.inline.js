try {
  var s = null;
  try { s = localStorage.getItem("ctcore-theme"); } catch (e) {}
  var dark = s === "dark" || (s !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
} catch (e) {}
