/* Stock filtering, in the browser.
 *
 * The stock page is a static export, so a filter that reloads the page cannot
 * work: the URL it would build does not exist as a file. This reads the values
 * off the cards instead and hides what does not match, which also makes the
 * dependent Make -> Model pair possible without a round trip.
 *
 * Everything degrades: with JavaScript off the form still submits to the
 * server-rendered stock page exactly as before.
 */
(function () {
    'use strict';

    var form = document.getElementById('main-search-form');
    var list = document.getElementById('stocklist');
    if (!form || !list) return;

    var cards = Array.prototype.slice.call(list.querySelectorAll('.vehicle'));
    if (!cards.length) return;

    var f = {
        make: form.querySelector('[name="make"]'),
        model: form.querySelector('[name="model"]'),
        fuel: form.querySelector('[name="fuel"]'),
        transmission: form.querySelector('[name="transmission"]'),
        body: form.querySelector('[name="bodytype"]'),
        minPrice: form.querySelector('[name="min_price"]'),
        maxPrice: form.querySelector('[name="max_price"]'),
        maxMileage: form.querySelector('[name="max_mileage"]'),
        ulez: form.querySelector('#ulezFilter')
    };

    var countEls = [document.getElementById('total-count'), document.getElementById('stock-count')];
    var num = function (el) { return el ? parseInt(el.value, 10) || 0 : 0; };
    var val = function (el) { return el ? el.value.trim() : ''; };

    /* Every model the stock actually holds, grouped by make, so the Model
     * dropdown can only ever offer something a car exists for. */
    var byMake = {};
    cards.forEach(function (c) {
        var make = c.getAttribute('data-make') || '';
        var model = c.getAttribute('data-model') || '';
        if (!make) return;
        byMake[make] = byMake[make] || {};
        if (model) byMake[make][model] = (byMake[make][model] || 0) + 1;
    });

    function modelOptions(make, keep) {
        if (!f.model) return;
        var current = keep ? f.model.value : '';
        var models = byMake[make] ? Object.keys(byMake[make]).sort() : [];
        if (!make) {
            models = [];
            Object.keys(byMake).forEach(function (m) {
                Object.keys(byMake[m]).forEach(function (md) {
                    if (models.indexOf(md) === -1) models.push(md);
                });
            });
            models.sort();
        }
        f.model.innerHTML = '<option value="">All Models</option>' + models.map(function (md) {
            return '<option value="' + md.replace(/"/g, '&quot;') + '"' + (md === current ? ' selected' : '') + '>' + md + '</option>';
        }).join('');
        f.model.disabled = models.length === 0;
    }

    function matches(card) {
        var g = function (k) { return card.getAttribute('data-' + k) || ''; };
        if (val(f.make) && g('make') !== val(f.make)) return false;
        if (val(f.model) && g('model') !== val(f.model)) return false;
        if (val(f.fuel) && g('fuel') !== val(f.fuel)) return false;
        if (val(f.transmission) && g('transmission') !== val(f.transmission)) return false;
        if (val(f.body) && g('body') !== val(f.body)) return false;
        if (f.ulez && f.ulez.checked && g('ulez') !== '1') return false;

        var price = parseInt(g('price'), 10) || 0;
        var min = num(f.minPrice), max = num(f.maxPrice);
        if (min && price < min) return false;
        if (max && price > max) return false;

        var miles = parseInt(g('mileage'), 10) || 0;
        var maxMiles = num(f.maxMileage);
        if (maxMiles && miles > maxMiles) return false;

        return true;
    }

    var empty = null;
    function apply(pushUrl) {
        var shown = 0;
        cards.forEach(function (card) {
            var ok = matches(card);
            card.closest('.col-md-6, .col-lg-4, .col-12, [class*="col-"]').style.display = ok ? '' : 'none';
            if (ok) shown++;
        });

        countEls.forEach(function (el) { if (el) el.textContent = shown; });
        var label = document.getElementById('stock-count-label');
        if (label) label.textContent = shown === 1 ? 'vehicle in stock' : 'vehicles in stock';

        var grid = list.querySelector('.row');
        if (grid) {
            if (!empty) {
                empty = document.createElement('div');
                empty.className = 'text-center py-5';
                empty.innerHTML = '<p class="mb-3">No cars match those filters.</p>' +
                    '<button type="button" class="btn btn-secondary" id="stock-clear">Clear filters</button>';
                list.querySelector('.container').appendChild(empty);
                empty.addEventListener('click', function (e) {
                    if (e.target.id !== 'stock-clear') return;
                    form.reset();
                    if (f.ulez) f.ulez.checked = false;
                    modelOptions('', false);
                    apply(true);
                });
            }
            empty.style.display = shown ? 'none' : '';
            grid.style.display = shown ? '' : 'none';
        }

        if (pushUrl) {
            var qs = new URLSearchParams();
            [['make', val(f.make)], ['model', val(f.model)], ['fuel', val(f.fuel)],
             ['transmission', val(f.transmission)], ['bodytype', val(f.body)],
             ['min_price', val(f.minPrice)], ['max_price', val(f.maxPrice)],
             ['max_mileage', val(f.maxMileage)]].forEach(function (pair) {
                if (pair[1]) qs.set(pair[0], pair[1]);
            });
            if (f.ulez && f.ulez.checked) qs.set('ulez', '1');
            var next = location.pathname + (qs.toString() ? '?' + qs.toString() : '');
            history.replaceState(null, '', next);
        }
    }

    form.addEventListener('submit', function (e) { e.preventDefault(); apply(true); });
    Object.keys(f).forEach(function (k) {
        if (!f[k]) return;
        f[k].addEventListener('change', function () {
            if (k === 'make') modelOptions(val(f.make), false);
            apply(true);
        });
    });

    /* Sorting, in place. The select used to submit the form, which cannot work
     * on a static page. */
    var sort = document.getElementById('sort-order-dropdown');
    if (sort) {
        sort.addEventListener('change', function (e) {
            e.preventDefault();
            var mode = sort.value;
            var grid = list.querySelector('.row');
            if (!grid) return;
            var sorted = cards.slice().sort(function (a, b) {
                var pa = parseInt(a.getAttribute('data-price'), 10) || 0;
                var pb = parseInt(b.getAttribute('data-price'), 10) || 0;
                var ma = parseInt(a.getAttribute('data-mileage'), 10) || 0;
                var mb = parseInt(b.getAttribute('data-mileage'), 10) || 0;
                if (mode === 'price-asc') return pa - pb;
                if (mode === 'price-desc') return pb - pa;
                if (mode === 'mileage-asc') return ma - mb;
                if (mode === 'mileage-desc') return mb - ma;
                return 0;
            });
            sorted.forEach(function (c) {
                var col = c.closest('[class*="col-"]');
                grid.appendChild(col);
            });
            apply(false);
        });
        var sortForm = sort.form;
        if (sortForm) sortForm.addEventListener('submit', function (e) { e.preventDefault(); });
        sort.removeAttribute('onchange');
    }

    /* Honour filters already in the URL, so a filtered stock link can be
     * shared or bookmarked. */
    (function fromUrl() {
        var qs = new URLSearchParams(location.search);
        [['make', f.make], ['model', f.model], ['fuel', f.fuel], ['transmission', f.transmission],
         ['bodytype', f.body], ['min_price', f.minPrice], ['max_price', f.maxPrice],
         ['max_mileage', f.maxMileage]].forEach(function (pair) {
            var v = qs.get(pair[0]);
            if (v && pair[1]) pair[1].value = v;
        });
        if (qs.get('ulez') && f.ulez) f.ulez.checked = true;
        modelOptions(val(f.make), true);
        if (location.search) apply(false);
    })();
})();
