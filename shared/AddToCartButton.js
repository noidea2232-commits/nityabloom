/* NityaBloom Soft 3D Tactile AddToCartButton Component */
(function (global) {
  'use strict';

  var SVG = {
    bag: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    cart: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>',
    check: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    spinner: '<svg class="nb-atc-spinner" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>',
    minus: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    plus: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>'
  };

  var toastRegion = null;
  var activeToastTimer = null;

  function ensureToastRegion() {
    if (toastRegion && document.body.contains(toastRegion)) return toastRegion;
    toastRegion = document.createElement('div');
    toastRegion.className = 'nb-toast-region';
    toastRegion.setAttribute('aria-live', 'polite');
    toastRegion.setAttribute('aria-atomic', 'true');
    document.body.appendChild(toastRegion);
    return toastRegion;
  }

  function showToast(opts) {
    var region = ensureToastRegion();
    if (activeToastTimer) {
      clearTimeout(activeToastTimer);
      activeToastTimer = null;
    }
    region.innerHTML = '';

    var toast = document.createElement('div');
    toast.className = 'nb-toast';
    toast.setAttribute('role', 'status');

    var msgSpan = document.createElement('span');
    msgSpan.className = 'nb-toast-msg';
    msgSpan.innerHTML = SVG.check;
    var textNode = document.createElement('span');
    textNode.textContent = 'Added - ' + (opts.pack ? opts.pack + ' ' : '') + opts.name + (typeof opts.price === 'number' && opts.price > 0 ? ' - ' + global.NityaBloomState.formatINR(opts.price) : '');
    msgSpan.appendChild(textNode);

    var actionEl;
    if (opts.viewCartUrl) {
      actionEl = document.createElement('a');
      actionEl.href = opts.viewCartUrl;
    } else {
      actionEl = document.createElement('button');
      actionEl.type = 'button';
    }
    actionEl.className = 'nb-toast-action';
    actionEl.textContent = opts.actionLabel || 'View Cart';
    if (typeof opts.onAction === 'function') {
      actionEl.addEventListener('click', function (e) {
        opts.onAction(e);
      });
    }

    toast.appendChild(msgSpan);
    toast.appendChild(actionEl);
    region.appendChild(toast);

    activeToastTimer = setTimeout(function () {
      toast.classList.add('is-leaving');
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 160);
    }, 3000);
  }

  function mount(container, config) {
    if (!container) return null;
    var cfg = Object.assign({
      productId: '',
      portal: 'home',
      name: '',
      pack: '',
      price: 0,
      img: '',
      variant: 'default', // 'default' | 'compact' | 'detail'
      disabled: false,
      disabledLabel: 'Out of stock',
      buttonLabel: 'Add',
      viewCartUrl: '../home-cart-drawer/HomeCartDrawer.html',
      actionLabel: 'View Cart',
      showStepperOnCart: true,
      simulateError: false,
      onChange: null,
      onViewCart: null
    }, config || {});

    var slot = document.createElement('div');
    slot.className = 'nb-atc-slot';
    container.innerHTML = '';
    container.appendChild(slot);

    var isBusy = false;

    function getMeta() {
      var resolved = typeof cfg.resolveMeta === 'function' ? cfg.resolveMeta() : {};
      return Object.assign({}, cfg, resolved);
    }

    function getAriaLabel(meta) {
      return 'Add ' + (meta.pack ? meta.pack + ' ' : '') + meta.name + ' to cart';
    }

    function renderButton(stateMode) {
      var meta = getMeta();
      slot.innerHTML = '';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-component-id', 'button-primary');
      btn.setAttribute('data-component-type', 'button');
      btn.setAttribute('data-component-variant', 'primary');
      btn.setAttribute('aria-label', getAriaLabel(meta));

      var cls = 'nb-atc-btn';
      if (meta.variant === 'compact') cls += ' nb-atc-compact';
      if (meta.variant === 'detail') cls += ' nb-atc-detail';
      if (meta.disabled || stateMode === 'disabled') {
        cls += ' is-disabled';
        btn.disabled = true;
      }
      if (stateMode === 'loading') {
        cls += ' is-loading';
        btn.disabled = true;
      }
      btn.className = cls;

      if (meta.disabled || stateMode === 'disabled') {
        btn.innerHTML = '<span class="nb-atc-default">' + (meta.disabledLabel || 'Out of stock') + '</span>';
      } else {
        btn.innerHTML =
          '<span class="nb-atc-default">' + SVG.bag + '<span>' + (meta.buttonLabel || 'Add') + '</span></span>' +
          '<span class="nb-atc-stage" aria-hidden="true">' +
            '<span class="nb-atc-fly-bag">' + SVG.bag + '</span>' +
            '<span class="nb-atc-fly-cart">' + SVG.cart + '</span>' +
          '</span>' +
          '<span class="nb-atc-loading-wrap">' + SVG.spinner + '<span>Adding</span></span>' +
          '<span class="nb-atc-success">' + SVG.check + '<span>Added</span></span>';
      }

      btn.addEventListener('click', function () {
        handleAddClick(btn);
      });

      slot.appendChild(btn);

      if (stateMode === 'error') {
        var err = document.createElement('div');
        err.className = 'nb-atc-error';
        err.setAttribute('role', 'alert');
        err.innerHTML = '<span>Could not add item</span>';
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'nb-atc-retry';
        retry.textContent = 'Try again';
        retry.addEventListener('click', function () {
          render();
          var newBtn = slot.querySelector('.nb-atc-btn');
          if (newBtn) handleAddClick(newBtn);
        });
        err.appendChild(retry);
        slot.appendChild(err);
      }
    }

    function renderStepper(qty) {
      var meta = getMeta();
      slot.innerHTML = '';

      var wrap = document.createElement('div');
      var cls = 'nb-atc-stepper';
      if (meta.variant === 'compact') cls += ' nb-atc-compact';
      if (meta.variant === 'detail') cls += ' nb-atc-detail';
      wrap.className = cls;

      var minusBtn = document.createElement('button');
      minusBtn.type = 'button';
      minusBtn.className = 'nb-atc-step-btn';
      minusBtn.setAttribute('aria-label', 'Decrease quantity of ' + meta.name);
      minusBtn.innerHTML = SVG.minus;

      var qtySpan = document.createElement('span');
      qtySpan.className = 'nb-atc-step-qty';
      qtySpan.setAttribute('aria-live', 'polite');
      qtySpan.textContent = String(qty);

      var plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'nb-atc-step-btn';
      plusBtn.setAttribute('aria-label', 'Increase quantity of ' + meta.name);
      plusBtn.innerHTML = SVG.plus;

      minusBtn.addEventListener('click', function () {
        var current = (global.NityaBloomState.getItem(meta.productId) || { qty: qty }).qty;
        var next = Math.max(0, current - 1);
        global.NityaBloomState.updateCartQty(meta.productId, next, meta);
        global.NityaBloomState.animateHeaderCart(meta.portal);
        if (typeof meta.onChange === 'function') meta.onChange(next, meta);
        if (next === 0) {
          renderButton();
        } else {
          qtySpan.textContent = String(next);
        }
      });

      plusBtn.addEventListener('click', function () {
        var current = (global.NityaBloomState.getItem(meta.productId) || { qty: qty }).qty;
        var next = current + 1;
        global.NityaBloomState.updateCartQty(meta.productId, next, meta);
        global.NityaBloomState.animateHeaderCart(meta.portal);
        qtySpan.textContent = String(next);
        if (typeof meta.onChange === 'function') meta.onChange(next, meta);
      });

      wrap.appendChild(minusBtn);
      wrap.appendChild(qtySpan);
      wrap.appendChild(plusBtn);
      slot.appendChild(wrap);
    }

    function handleAddClick(btn) {
      var meta = getMeta();
      if (isBusy || meta.disabled) return;
      isBusy = true;

      var reduceMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

      // 3. Immediate tactile press-in (150ms)
      btn.classList.add('is-pressing');

      setTimeout(function () {
        btn.classList.remove('is-pressing');

        if (meta.simulateError) {
          meta.simulateError = false;
          isBusy = false;
          renderButton('error');
          return;
        }

        if (reduceMotion) {
          finalizeAdd(btn, meta, 600);
          return;
        }

        // 4. Fly animation (800ms)
        btn.classList.add('is-animating');
        setTimeout(function () {
          btn.classList.remove('is-animating');
          finalizeAdd(btn, meta, 1200);
        }, 800);
      }, 150);
    }

    function finalizeAdd(btn, meta, successDuration) {
      // 5. Success state (1.2s): #C74A17 + Check + "Added"
      btn.classList.add('is-added');

      // Call existing global addToCart(productId)
      global.addToCart(meta.productId, meta);
      global.NityaBloomState.animateHeaderCart(meta.portal);

      // 7. Floating Toast notification (3s auto-hide)
      showToast({
        name: meta.name,
        pack: meta.pack,
        price: meta.price,
        viewCartUrl: meta.viewCartUrl,
        actionLabel: meta.actionLabel,
        onAction: meta.onViewCart
      });

      if (typeof meta.onChange === 'function') {
        var currentItem = global.NityaBloomState.getItem(meta.productId);
        meta.onChange(currentItem ? currentItem.qty : 1, meta);
      }

      setTimeout(function () {
        isBusy = false;
        btn.classList.remove('is-added');
        var item = global.NityaBloomState.getItem(meta.productId);
        if (meta.showStepperOnCart && item && item.qty > 0) {
          renderStepper(item.qty);
        } else {
          renderButton();
        }
      }, successDuration);
    }

    function render() {
      var meta = getMeta();
      if (meta.disabled) {
        renderButton('disabled');
        return;
      }
      var item = global.NityaBloomState.getItem(meta.productId);
      if (meta.showStepperOnCart && item && item.qty > 0) {
        renderStepper(item.qty);
      } else {
        renderButton();
      }
    }

    render();

    return {
      refresh: render,
      setLoading: function (loading) { renderButton(loading ? 'loading' : undefined); },
      setError: function () { renderButton('error'); }
    };
  }

  global.AddToCartButton = {
    mount: mount,
    showToast: showToast
  };
})(window);

