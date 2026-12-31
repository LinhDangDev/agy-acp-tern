(() => {
  "use strict";

  const root = document.documentElement;
  const live = document.getElementById("live");
  const announce = (message) => {
    if (!live) return;
    live.textContent = "";
    window.setTimeout(() => {
      live.textContent = message;
    }, 30);
  };

  /* ---------- Theme toggle ---------- */

  const themeBtn = document.getElementById("theme-toggle");
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

  const makeIcon = (name) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  };

  const resolvedTheme = () =>
    root.dataset.theme || (darkQuery.matches ? "dark" : "light");

  const syncThemeButton = () => {
    if (!themeBtn) return;
    const theme = resolvedTheme();
    const label =
      theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
    themeBtn.setAttribute("aria-label", label);
    themeBtn.title = label;
    themeBtn.replaceChildren(makeIcon(theme === "dark" ? "sun" : "moon"));
  };

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = resolvedTheme() === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try {
        localStorage.setItem("agy-omp-theme", next);
      } catch (error) {
        /* storage may be unavailable; the toggle still works for this page */
      }
      syncThemeButton();
    });
    if (typeof darkQuery.addEventListener === "function") {
      darkQuery.addEventListener("change", syncThemeButton);
    }
    syncThemeButton();
  }

  /* ---------- Copy buttons ---------- */

  const copyText = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (!ok) throw new Error("copy failed");
  };

  document.querySelectorAll("[data-copy]").forEach((button) => {
    const label = button.querySelector(".copy-label");
    const initial = label ? label.textContent : "";
    let timer;

    const reset = () => {
      button.classList.remove("is-copied");
      if (label) label.textContent = initial;
      const use = button.querySelector("use");
      if (use) use.setAttribute("href", "#i-copy");
    };

    button.addEventListener("click", async () => {
      const target = document.getElementById(button.dataset.copy);
      if (!target) return;
      window.clearTimeout(timer);
      try {
        await copyText(target.textContent.trim());
        button.classList.add("is-copied");
        if (label) label.textContent = "Copied";
        const use = button.querySelector("use");
        if (use) use.setAttribute("href", "#i-check");
        announce("Copied to clipboard");
        timer = window.setTimeout(reset, 1800);
      } catch (error) {
        if (label) label.textContent = "Copy failed";
        announce("Copy failed. Select the text and copy it manually.");
        timer = window.setTimeout(() => {
          if (label) label.textContent = initial;
        }, 1800);
      }
    });
  });

  /* ---------- Hero install platform switch ---------- */

  const heroCmd = document.getElementById("hero-install-cmd");
  const heroPrompt = document.getElementById("hero-install-prompt");
  const heroOsButtons = Array.from(document.querySelectorAll("[data-hero-os]"));
  if (heroCmd && heroOsButtons.length) {
    const heroPlatforms = {
      linux: { source: "code-linux", prompt: "$" },
      windows: { source: "code-windows", prompt: "PS>" },
    };
    const selectHeroPlatform = (button) => {
      const platform = heroPlatforms[button.dataset.heroOs];
      const source = platform ? document.getElementById(platform.source) : null;
      if (!source) return;
      heroCmd.textContent = source.textContent.trim();
      if (heroPrompt) heroPrompt.textContent = platform.prompt;
      heroOsButtons.forEach((other) => {
        const on = other === button;
        other.classList.toggle("is-on", on);
        other.setAttribute("aria-pressed", String(on));
      });
    };
    heroOsButtons.forEach((button, i) => {
      button.addEventListener("click", () => selectHeroPlatform(button));
      button.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const next = heroOsButtons[(i + (event.key === "ArrowRight" ? 1 : heroOsButtons.length - 1)) % heroOsButtons.length];
        selectHeroPlatform(next);
        next.focus();
      });
    });
  }

  /* ---------- Tabs ---------- */

  document.querySelectorAll("[data-tabs]").forEach((container) => {
    const tablist = container.querySelector('[role="tablist"]');
    if (!tablist) return;
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    const panels = Array.from(container.children).filter(
      (child) => child.getAttribute("role") === "tabpanel",
    );
    if (!tabs.length || tabs.length !== panels.length) return;

    const select = (index, moveFocus) => {
      tabs.forEach((tab, i) => {
        const on = i === index;
        tab.setAttribute("aria-selected", String(on));
        tab.tabIndex = on ? 0 : -1;
        panels[i].hidden = !on;
      });
      const active = tabs[index];
      if (moveFocus) active.focus();
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
    };

    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(i, false));
      tab.addEventListener("keydown", (event) => {
        let next = null;
        if (event.key === "ArrowRight") next = (i + 1) % tabs.length;
        else if (event.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        select(next, true);
      });
    });
  });

  /* ---------- Gallery lightbox ---------- */

  const lightbox = document.getElementById("lightbox");
  if (lightbox) {
    const photo = lightbox.querySelector("img");
    const caption = lightbox.querySelector("#lightbox-caption");
    const closeBtn = lightbox.querySelector("[data-lightbox-close]");

    const openLightbox = (shot) => {
      const preview = shot.querySelector("img");
      const full = shot.dataset.full || (preview ? preview.src : "");
      if (!full || !photo) return;
      const text = shot.dataset.caption || (preview ? preview.alt : "");
      photo.src = full;
      photo.alt = text;
      if (caption) caption.textContent = text;
      if (typeof lightbox.showModal === "function") lightbox.showModal();
      else lightbox.setAttribute("open", "");
    };

    document.querySelectorAll(".shot[data-full]").forEach((shot) => {
      shot.setAttribute("aria-haspopup", "dialog");
      const preview = shot.querySelector("img");
      const description = shot.dataset.caption || (preview ? preview.alt : "");
      if (description) shot.setAttribute("aria-label", "Open full size: " + description);
      shot.addEventListener("click", () => openLightbox(shot));
    });

    if (closeBtn) closeBtn.addEventListener("click", () => lightbox.close());

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      lightbox.addEventListener("click", (event) => {
        if (event.target !== lightbox) return;
        const rect = lightbox.getBoundingClientRect();
        const inside =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
        if (!inside) lightbox.close();
      });
    }

    lightbox.addEventListener("close", () => {
      if (!photo) return;
      photo.removeAttribute("src");
      photo.alt = "";
    });
  }

  /* ---------- Mobile nav popover ---------- */

  const mobileNav = document.getElementById("mobile-nav");
  if (mobileNav && typeof mobileNav.hidePopover === "function") {
    mobileNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => mobileNav.hidePopover());
    });
  }

  /* ---------- Reveal on scroll ---------- */

  const reveals = document.querySelectorAll(".reveal");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!("IntersectionObserver" in window) || reduced) {
    reveals.forEach((el) => el.classList.add("is-visible"));
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    reveals.forEach((el) => observer.observe(el));
  }
})();
