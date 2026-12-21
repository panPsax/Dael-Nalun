export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function showToast(message, type = "info", durationMs = 2800) {
  const root = document.getElementById("toastRoot");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, durationMs);
}

export function showModal({ title, contentEl, actions = [] }) {
  const root = document.getElementById("modalRoot");
  if (!root) return;
  root.innerHTML = "";

  const box = document.createElement("div");
  box.className = "modal-box";

  const h = document.createElement("h3");
  h.className = "modal-title";
  h.textContent = title || "";
  box.appendChild(h);

  const body = document.createElement("div");
  body.className = "modal-body";
  if (typeof contentEl === "string") body.innerHTML = contentEl;
  else if (contentEl) body.appendChild(contentEl);
  box.appendChild(body);

  if (actions.length) {
    const row = document.createElement("div");
    row.className = "btn-row";
    actions.forEach(a => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = a.className || "";
      btn.textContent = a.label;
      btn.onclick = () => {
        if (a.closeOnClick !== false) closeModal();
        if (a.onClick) a.onClick();
      };
      row.appendChild(btn);
    });
    box.appendChild(row);
  }

  root.appendChild(box);
  root.classList.remove("hidden");

  root.onclick = (e) => {
    if (e.target === root) closeModal();
  };
}

export function closeModal() {
  const root = document.getElementById("modalRoot");
  if (!root) return;
  root.classList.add("hidden");
  root.innerHTML = "";
}

export function showConfirm(title, message, confirmLabel = "Potvrdit", danger = true) {
  return new Promise(resolve => {
    const p = document.createElement("p");
    p.style.margin = "0";
    p.textContent = message;
    showModal({
      title,
      contentEl: p,
      actions: [
        { label: "Zrušit", onClick: () => resolve(false) },
        { label: confirmLabel, className: danger ? "danger" : "primary", onClick: () => resolve(true) }
      ]
    });
  });
}
