/* ==========================================================================
   РегионИТ — Интерактивная логика (нативный dialog, заявки, меню, WAI-ARIA табы)
   ========================================================================== */

(function () {
  "use strict";

  // Мобильное меню
  const burgerBtn = document.querySelector("[data-burger]");
  const mobileMenu = document.querySelector("[data-mobile-menu]");

  if (burgerBtn && mobileMenu) {
    burgerBtn.addEventListener("click", function () {
      const isOpen = mobileMenu.classList.toggle("open");
      burgerBtn.setAttribute("aria-expanded", String(isOpen));
    });
  }

  // Нативное модальное окно (<dialog>) для заказа звонка
  const dialog = document.getElementById("callback-modal");
  const modalForm = document.getElementById("modal-callback-form");
  const modalSuccess = document.getElementById("modal-callback-success");
  const modalContextText = document.getElementById("modal-context-text");
  const modalContextInput = document.getElementById("modal-context-input");
  const modalNameInput = document.getElementById("modal-name");

  function openCallbackModal(contextLabel) {
    if (!dialog) return;
    const label = contextLabel || "Консультация специалиста ООО «Региональная IT компания»";
    if (modalContextText) modalContextText.textContent = label;
    if (modalContextInput) modalContextInput.value = label;

    if (modalForm) {
      modalForm.style.display = "block";
      modalForm.reset();
    }
    if (modalSuccess) {
      modalSuccess.classList.remove("visible");
    }
    clearErrors(dialog);

    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }

    if (modalNameInput) {
      modalNameInput.focus();
    }
  }

  function closeCallbackModal() {
    if (!dialog) return;
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }

  document.querySelectorAll("[data-open-callback]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const contextLabel = btn.getAttribute("data-context");
      if (mobileMenu && mobileMenu.classList.contains("open")) {
        mobileMenu.classList.remove("open");
        if (burgerBtn) burgerBtn.setAttribute("aria-expanded", "false");
      }
      openCallbackModal(contextLabel);
    });
  });

  if (dialog) {
    dialog.querySelectorAll("[data-close-modal]").forEach(function (el) {
      el.addEventListener("click", closeCallbackModal);
    });

    // Закрытие по клику на фон (::backdrop)
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) {
        closeCallbackModal();
      }
    });
  }

  // Форматирование российского номера телефона (+7 (XXX) XXX-XX-XX)
  function formatPhone(raw) {
    let digits = raw.replace(/\D/g, "");
    if (!digits) return "";
    if (digits[0] === "8" || digits[0] === "7") {
      digits = "7" + digits.slice(1);
    } else {
      digits = "7" + digits;
    }
    digits = digits.slice(0, 11);

    let result = "+7";
    if (digits.length > 1) {
      result += " (" + digits.slice(1, 4);
    }
    if (digits.length >= 4) {
      result += ") " + digits.slice(4, 7);
    }
    if (digits.length >= 7) {
      result += "-" + digits.slice(7, 9);
    }
    if (digits.length >= 9) {
      result += "-" + digits.slice(9, 11);
    }
    return result;
  }

  document.querySelectorAll('input[type="tel"]').forEach(function (input) {
    input.addEventListener("input", function () {
      input.value = formatPhone(input.value);
      if (input.getAttribute("aria-invalid") === "true" && input.value.replace(/\D/g, "").length >= 11) {
        input.removeAttribute("aria-invalid");
        const errId = input.getAttribute("aria-describedby");
        const errEl = errId ? document.getElementById(errId) : null;
        if (errEl) errEl.classList.remove("visible");
      }
    });
  });

  document.querySelectorAll('input[name="name"]').forEach(function (input) {
    input.addEventListener("input", function () {
      if (input.getAttribute("aria-invalid") === "true" && input.value.trim().length >= 2) {
        input.removeAttribute("aria-invalid");
        const errId = input.getAttribute("aria-describedby");
        const errEl = errId ? document.getElementById(errId) : null;
        if (errEl) errEl.classList.remove("visible");
      }
    });
  });

  function clearErrors(scope) {
    if (!scope) return;
    scope.querySelectorAll(".form-error").forEach(function (err) {
      err.classList.remove("visible");
    });
    scope.querySelectorAll("[aria-invalid]").forEach(function (field) {
      field.removeAttribute("aria-invalid");
    });
  }

  // Единая обработка всех форм обратного звонка (диалог + встроенные формы)
  document.querySelectorAll("[data-callback-form]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const container = form.closest("[data-form-wrapper]") || form.parentElement;
      clearErrors(container);

      const nameField = form.querySelector('input[name="name"]');
      const phoneField = form.querySelector('input[name="phone"]');
      const contextField = form.querySelector('input[name="context"]');

      const nameVal = nameField ? nameField.value.trim() : "";
      const phoneVal = phoneField ? phoneField.value.trim() : "";
      const phoneDigits = phoneVal.replace(/\D/g, "");

      let firstInvalid = null;

      if (nameVal.length < 2) {
        const nameErr = form.querySelector('[data-error="name"]');
        if (nameErr) nameErr.classList.add("visible");
        if (nameField) {
          nameField.setAttribute("aria-invalid", "true");
          firstInvalid = firstInvalid || nameField;
        }
      }

      if (phoneDigits.length < 11) {
        const phoneErr = form.querySelector('[data-error="phone"]');
        if (phoneErr) phoneErr.classList.add("visible");
        if (phoneField) {
          phoneField.setAttribute("aria-invalid", "true");
          firstInvalid = firstInvalid || phoneField;
        }
      }

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      const payload = {
        name: nameVal,
        phone: phoneVal,
        context: contextField ? contextField.value : "Заявка с сайта",
        page: window.location.pathname.split("/").pop() || "index.html",
        createdAt: new Date().toISOString()
      };

      try {
        const history = JSON.parse(localStorage.getItem("regionit_leads") || "[]");
        history.push(payload);
        localStorage.setItem("regionit_leads", JSON.stringify(history));
      } catch (e) {
        // Игнорируем ограничения localStorage
      }

      /*
       * Для подключения к реальному бэкенду / Битрикс24 / 1С / Telegram-боту:
       * fetch("https://your-endpoint.example/lead", {
       *   method: "POST",
       *   headers: { "Content-Type": "application/json" },
       *   body: JSON.stringify(payload)
       * });
       */

      const successBox = container ? container.querySelector("[data-form-success]") : null;
      const summaryName = successBox ? successBox.querySelector("[data-lead-name]") : null;
      const summaryPhone = successBox ? successBox.querySelector("[data-lead-phone]") : null;

      if (summaryName) summaryName.textContent = nameVal;
      if (summaryPhone) summaryPhone.textContent = phoneVal;

      form.style.display = "none";
      if (successBox) {
        successBox.classList.add("visible");
        successBox.focus();
      }
    });
  });

  // Доступные WAI-ARIA вкладки для интерактивного демо «Звонковед»
  document.querySelectorAll("[data-demo-tabs]").forEach(function (tabsRoot) {
    const tabs = Array.from(tabsRoot.querySelectorAll('[role="tab"]'));
    const shell = tabsRoot.closest(".demo-shell");
    if (!shell || tabs.length === 0) return;

    function activateTab(tab, shouldFocus) {
      const targetId = tab.getAttribute("data-tab-target");
      tabs.forEach(function (t) {
        const isCurrent = t === tab;
        t.classList.toggle("active", isCurrent);
        t.setAttribute("aria-selected", String(isCurrent));
        t.setAttribute("tabindex", isCurrent ? "0" : "-1");
      });

      shell.querySelectorAll('[role="tabpanel"]').forEach(function (panel) {
        const isTarget = panel.getAttribute("data-tab-panel") === targetId;
        panel.classList.toggle("active", isTarget);
        panel.hidden = !isTarget;
      });

      if (shouldFocus) {
        tab.focus();
      }
    }

    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () {
        activateTab(tab, false);
      });

      tab.addEventListener("keydown", function (event) {
        let nextIndex = null;
        if (event.key === "ArrowRight") {
          nextIndex = (index + 1) % tabs.length;
        } else if (event.key === "ArrowLeft") {
          nextIndex = (index - 1 + tabs.length) % tabs.length;
        } else if (event.key === "Home") {
          nextIndex = 0;
        } else if (event.key === "End") {
          nextIndex = tabs.length - 1;
        }

        if (nextIndex !== null) {
          event.preventDefault();
          activateTab(tabs[nextIndex], true);
        }
      });
    });
  });
})();
