// Trusted Types safe DOM building. Never pass site text to innerHTML.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});

  /**
   * Build an element.
   * props: {class, text, title, type, value, attrs, style, on}
   */
  function el(tag, props, children) {
    const node = document.createElement(tag);
    const p = props || {};
    if (p.class) node.className = p.class;
    if (p.text != null) node.textContent = String(p.text);
    if (p.title) node.title = String(p.title);
    if (p.type) node.setAttribute("type", String(p.type));
    if (p.value != null && "value" in node) node.value = String(p.value);
    if (p.attrs) {
      Object.keys(p.attrs).forEach((k) => {
        if (p.attrs[k] === true) node.setAttribute(k, "");
        else if (p.attrs[k] !== false && p.attrs[k] != null) node.setAttribute(k, String(p.attrs[k]));
      });
    }
    if (p.style) Object.assign(node.style, p.style);
    if (p.on) {
      Object.keys(p.on).forEach((evt) => node.addEventListener(evt, p.on[evt]));
    }
    (children || []).forEach((child) => {
      if (child == null) return;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function setText(node, text) {
    if (node && node.textContent !== String(text)) node.textContent = String(text);
  }

  HS.dom = { el, clear, setText };
})();
