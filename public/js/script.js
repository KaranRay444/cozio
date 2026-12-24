// Cozio front-end behaviour. Every block guards for missing elements,
// so this file is safe to load on every page.
(function () {
  "use strict";

  var inr = function (n) { return "₹" + Number(n || 0).toLocaleString("en-IN"); };

  document.addEventListener("DOMContentLoaded", function () {
    /* ---- Bootstrap form validation ---- */
    document.querySelectorAll(".needs-validation").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        if (!form.checkValidity()) {
          event.preventDefault();
          event.stopPropagation();
        }
        form.classList.add("was-validated");
      });
    });

    /* ---- Confirm before destructive submits ---- */
    document.querySelectorAll(".delete-form").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        var message = form.getAttribute("data-confirm") ||
          "Are you sure you want to delete this listing?";
        if (!window.confirm(message)) event.preventDefault();
      });
    });

    /* ---- Flash toasts: close button + auto-dismiss ---- */
    document.querySelectorAll(".cz-toast").forEach(function (toast) {
      var dismiss = function () {
        toast.classList.add("is-leaving");
        setTimeout(function () { toast.remove(); }, 320);
      };
      var closeBtn = toast.querySelector("[data-cz-toast-close]");
      if (closeBtn) closeBtn.addEventListener("click", dismiss);
      setTimeout(dismiss, 5500);
    });

    /* ---- Password visibility toggles ---- */
    document.querySelectorAll("[data-toggle-password]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var input = document.getElementById(btn.getAttribute("data-toggle-password"));
        if (!input) return;
        var show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
        var icon = btn.querySelector("i");
        if (icon) icon.className = show ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
        input.focus();
      });
    });

    /* ---- OTP inputs: digits only ---- */
    document.querySelectorAll("[data-otp]").forEach(function (input) {
      input.addEventListener("input", function () {
        input.value = input.value.replace(/\D/g, "").slice(0, 6);
      });
    });

    /* ---- Date inputs cannot be in the past ---- */
    var today = new Date().toISOString().slice(0, 10);
    document.querySelectorAll("input[type='date'][data-min-today]").forEach(function (input) {
      if (!input.min) input.min = today;
    });
    // Keep each check-out after its check-in (hero, filters, booking).
    [["heroCheckIn", "heroCheckOut"], ["filterCheckIn", "filterCheckOut"], ["checkIn", "checkOut"]]
      .forEach(function (pair) {
        var ci = document.getElementById(pair[0]);
        var co = document.getElementById(pair[1]);
        if (!ci || !co) return;
        ci.addEventListener("change", function () {
          if (ci.value) {
            co.min = ci.value;
            if (co.value && co.value <= ci.value) co.value = "";
          }
        });
      });

    /* ---- Wishlist hearts: optimistic toggle, POST /wishlist/:id ---- */
    document.querySelectorAll(".js-wishlist-form").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var btn = form.querySelector("button");
        if (!btn || btn.disabled) return;
        var icon = btn.querySelector("i.fa-heart");
        var label = btn.querySelector("span");
        var wasSaved = btn.classList.contains("is-saved") ||
          (icon && icon.classList.contains("fa-solid"));
        var apply = function (saved) {
          btn.classList.toggle("is-saved", saved);
          btn.setAttribute("aria-pressed", String(saved));
          if (icon) {
            icon.classList.toggle("fa-solid", saved);
            icon.classList.toggle("fa-regular", !saved);
            icon.classList.toggle("text-danger", saved);
          }
          if (label) label.textContent = saved ? "Saved" : "Save";
        };
        apply(!wasSaved);
        btn.disabled = true;
        fetch(form.action, {
          method: "POST",
          headers: { "X-Requested-With": "fetch" },
          credentials: "same-origin"
        }).then(function (res) {
          if (!res.ok) throw new Error("wishlist toggle failed");
        }).catch(function () {
          apply(wasSaved); // revert on failure
        }).finally(function () {
          btn.disabled = false;
        });
      });
    });

    /* ---- Tax toggle on the listings page ---- */
    var taxSwitch = document.getElementById("flexSwitchCheckDefault");
    if (taxSwitch) {
      taxSwitch.addEventListener("change", function () {
        document.body.classList.toggle("cz-show-tax", taxSwitch.checked);
      });
    }

    /* ---- Gallery thumbnails on the show page ---- */
    var galleryMain = document.getElementById("galleryMain");
    if (galleryMain) {
      document.querySelectorAll("[data-gallery-thumb]").forEach(function (thumb) {
        thumb.addEventListener("click", function () {
          galleryMain.src = thumb.getAttribute("data-gallery-thumb");
          document.querySelectorAll("[data-gallery-thumb]").forEach(function (t) {
            t.classList.toggle("is-active", t === thumb);
          });
        });
      });
    }

    /* ---- Booking price breakup (show page) ---- */
    var card = document.querySelector("[data-booking-card]");
    var ci = document.getElementById("checkIn");
    var co = document.getElementById("checkOut");
    var box = document.getElementById("quoteBox");
    if (card && ci && co && box) {
      var listingId = card.getAttribute("data-listing-id");
      var nightly = Number(card.getAttribute("data-price") || 0);
      var coupon = document.getElementById("couponCode");
      var seq = 0;

      var renderLocal = function (nights) {
        box.innerHTML =
          '<div class="cz-price-row"><span>' + inr(nightly) + " × " + nights +
          (nights === 1 ? " night" : " nights") + "</span><span>" + inr(nightly * nights) + "</span></div>" +
          '<div class="cz-price-row"><span>Fees &amp; taxes</span><span>Calculated at booking</span></div>';
      };

      var update = function () {
        if (!ci.value || !co.value) return;
        var nights = Math.round((new Date(co.value) - new Date(ci.value)) / 86400000);
        if (!(nights > 0)) {
          box.textContent = "Check-out must be after check-in.";
          return;
        }
        renderLocal(nights);
        if (!listingId) return;
        var mine = ++seq;
        var url = "/api/v1/listings/" + encodeURIComponent(listingId) +
          "/quote?checkIn=" + ci.value + "&checkOut=" + co.value +
          (coupon && coupon.value ? "&couponCode=" + encodeURIComponent(coupon.value.trim()) : "");
        fetch(url, { credentials: "same-origin" })
          .then(function (res) { return res.json(); })
          .then(function (d) {
            if (mine !== seq) return; // a newer request superseded this one
            if (d && d.data) {
              var q = d.data;
              var rows =
                '<div class="cz-price-row"><span>' + inr(q.avgNightly) + " avg × " + q.nights +
                (q.nights === 1 ? " night" : " nights") + "</span><span>" +
                inr(q.avgNightly * q.nights) + "</span></div>";
              if (q.discount) {
                rows += '<div class="cz-price-row text-success"><span>Coupon discount</span><span>−' +
                  inr(q.discount) + "</span></div>";
              }
              rows += '<div class="cz-price-row"><span>Fees &amp; taxes</span><span>Included below</span></div>' +
                '<div class="cz-price-row cz-price-row--total"><span>Total</span><span>' +
                inr(q.total) + "</span></div>";
              box.innerHTML = rows;
            } else if (d && d.error) {
              box.textContent = d.error;
            }
          })
          .catch(function () { /* local estimate already shown */ });
      };

      ci.addEventListener("change", update);
      co.addEventListener("change", update);
      if (coupon) coupon.addEventListener("change", update);
    }
  });
})();
