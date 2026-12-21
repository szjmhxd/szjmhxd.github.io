/**
 * 侧栏「网站信息」从自托管 Umami 获取本站访客数与本站总浏览量
 *
 * 安全说明：不使用账号 token，而是通过 Umami 公开分享链接（只读、仅概览）
 * 换取 share token 后请求统计接口，share token 权限仅限该分享配置。
 */
(function () {
  'use strict';

  var UMAMI_BASE = 'https://umami.szjmhxd.online';
  var SHARE_SLUG = 'wN2Dt3rMgEy8ye5U';

  var shareToken = null;
  var shareTokenPromise = null;
  var loading = false;
  var failCount = 0;

  function fetchWithRetry(url, options, attempts) {
    attempts = attempts || 3;
    return fetch(url, options).then(function (res) {
      if (!res.ok && attempts > 1) throw new Error('HTTP ' + res.status);
      return res;
    }).catch(function (err) {
      if (attempts <= 1) throw err;
      var delay = 800 * (4 - attempts);
      return new Promise(function (resolve) { window.setTimeout(resolve, delay); })
        .then(function () { return fetchWithRetry(url, options, attempts - 1); });
    });
  }

  function fetchShareToken() {
    if (shareToken) return Promise.resolve(shareToken);
    if (shareTokenPromise) return shareTokenPromise;

    shareTokenPromise = fetchWithRetry(UMAMI_BASE + '/api/share/' + SHARE_SLUG, {
      headers: { Accept: 'application/json' }
    })
      .then(function (res) {
        if (!res.ok) throw new Error('share token HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.token) throw new Error('share token missing');
        shareToken = data.token;
        return shareToken;
      })
      .catch(function (err) {
        shareTokenPromise = null;
        throw err;
      });

    return shareTokenPromise;
  }

  function getValue(stat) {
    if (stat && typeof stat === 'object' && typeof stat.value !== 'undefined') {
      return stat.value;
    }
    return stat;
  }

  function formatNumber(value) {
    var num = Number(value);
    if (!isFinite(num)) return '--';
    return num.toLocaleString('zh-CN');
  }

  function createRow(id, label) {
    var item = document.createElement('div');
    item.className = 'webinfo-item';

    var name = document.createElement('div');
    name.className = 'item-name';
    name.textContent = label + ' :';

    var count = document.createElement('div');
    count.className = 'item-count';
    count.id = id;
    count.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

    item.appendChild(name);
    item.appendChild(count);
    return item;
  }

  function ensureRows() {
    var webinfo = document.querySelector('.card-webinfo .webinfo');
    if (!webinfo) return null;

    var uv = document.getElementById('umami-site-uv');
    var pv = document.getElementById('umami-site-pv');

    if (!uv || !pv) {
      var lastPush = webinfo.querySelector('.webinfo-item #last-push-date');
      var beforeItem = lastPush ? lastPush.closest('.webinfo-item') : null;

      if (!uv) {
        uv = createRow('umami-site-uv', '本站访客数');
        if (beforeItem) webinfo.insertBefore(uv, beforeItem);
        else webinfo.appendChild(uv);
        uv = document.getElementById('umami-site-uv');
      }
      if (!pv) {
        pv = createRow('umami-site-pv', '本站总浏览量');
        if (beforeItem) webinfo.insertBefore(pv, beforeItem);
        else webinfo.appendChild(pv);
        pv = document.getElementById('umami-site-pv');
      }
    }

    return {
      uv: document.getElementById('umami-site-uv'),
      pv: document.getElementById('umami-site-pv')
    };
  }

  function setText(el, value) {
    if (el) el.textContent = value;
  }

  function loadStats() {
    var els = ensureRows();
    if (!els || loading) return;
    loading = true;

    fetchShareToken()
      .then(function (token) {
        var now = Date.now();
        var url = UMAMI_BASE + '/api/websites/9151455e-6ecd-4618-93f2-33b6d9a756ab/stats?startAt=0&endAt=' + now;
        return fetchWithRetry(url, {
          headers: {
            Accept: 'application/json',
            'x-umami-share-token': token,
            'x-umami-share-context': '1'
          }
        });
      })
      .then(function (res) {
        if (!res.ok) throw new Error('stats HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        failCount = 0;
        setText(els.uv, formatNumber(getValue(data.visitors)));
        setText(els.pv, formatNumber(getValue(data.pageviews)));
      })
      .catch(function (err) {
        console.warn('Umami stats unavailable:', err);
        failCount += 1;
        setText(document.getElementById('umami-site-uv'), '--');
        setText(document.getElementById('umami-site-pv'), '--');
        if (failCount < 3) {
          window.setTimeout(function () { loadStats(); }, 5000 * failCount);
        }
      })
      .finally(function () {
        loading = false;
      });
  }

  function scheduleLoad(delay) {
    window.setTimeout(loadStats, delay || 0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { scheduleLoad(0); });
  } else {
    scheduleLoad(0);
  }

  // 兼容 butterfly pjax / swup 局部刷新
  document.addEventListener('pjax:complete', function () { scheduleLoad(300); });
  document.addEventListener('swup:page:view', function () { scheduleLoad(300); });
})();