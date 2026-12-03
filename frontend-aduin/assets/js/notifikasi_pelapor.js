(function () {
  'use strict';

  const A = window.ADUIN;
  const API = A.API;
  const sesi = A.getSession();
  if (!sesi || !['mahasiswa', 'dosen'].includes(sesi.role)) return;

  const $ = (selector, root) => root.querySelector(selector);
  const buatElemen = (tag, className, teks) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (teks !== undefined) el.textContent = teks;
    return el;
  };
  const PAGE_SIZE = 10;

  let unreadCount = 0;
  let panelTab = 'semua';
  let panelRequest = 0;
  let pageTab = 'semua';
  let pageNumber = 1;
  let pageRequest = 0;
  let panelLoading = false;
  let pageLoading = false;
  let panelReloadPending = false;
  let pageReloadPending = false;

  function validasiRespons(data) {
    if (!data || !Number.isInteger(Number(data.jumlah_belum_dibaca)) ||
        !Array.isArray(data.items) ||
        data.items.some((item) => !Number.isSafeInteger(Number(item.id)) ||
          Number(item.id) <= 0 || !Number.isSafeInteger(Number(item.id_pengaduan)) ||
          Number(item.id_pengaduan) <= 0 || !['selesai', 'dikembalikan'].includes(item.tipe))) {
      throw new Error('Respons notifikasi tidak valid.');
    }
    return data;
  }

  function pesanGalat(error) {
    const pesanHTTP = {
      401: 'Sesi berakhir, silakan login ulang.',
      403: 'Anda tidak punya akses.',
      500: 'Terjadi kesalahan server.',
    };
    return pesanHTTP[error.status] || error.message || 'Gagal memuat notifikasi.';
  }

  async function ambilNotifikasi(tab, page, limit) {
    const data = validasiRespons(await API.get('api/notifikasi.php', { tab: tab, page: page, limit: limit }));
    unreadCount = Number(data.jumlah_belum_dibaca);
    perbaruiBadge();
    return data.items;
  }

  function buatItem(item) {
    const baris = buatElemen('article', 'reporter-notification-item' + (item.dibaca ? '' : ' is-unread'));
    const ikon = buatElemen('span', 'reporter-notification-icon ' + item.tipe);
    ikon.textContent = item.tipe === 'selesai' ? '✓' : '↶';
    ikon.setAttribute('aria-label', item.tipe === 'selesai' ? 'Laporan selesai' : 'Laporan dikembalikan');

    const konten = buatElemen('div', 'reporter-notification-content');
    const buka = buatElemen('button', 'reporter-notification-open');
    buka.type = 'button';
    buka.addEventListener('click', () => tandaiDanBuka(item));
    const judul = buatElemen('span', 'reporter-notification-title', item.judul);
    const pesan = buatElemen('span', 'reporter-notification-message', item.pesan);
    const waktu = buatElemen('time', 'reporter-notification-time', item.waktu_relatif);
    waktu.dateTime = item.dibuat_pada;
    waktu.title = item.dibuat_pada;
    buka.append(judul, pesan, waktu);
    konten.appendChild(buka);

    if (item.tipe === 'dikembalikan') {
      const perbaiki = buatElemen('button', 'reporter-notification-fix', 'Perbaiki laporan');
      perbaiki.type = 'button';
      perbaiki.addEventListener('click', () => tandaiDanBuka(item));
      konten.appendChild(perbaiki);
    }

    baris.append(ikon, konten);
    if (!item.dibaca) {
      const titik = buatElemen('span', 'reporter-notification-unread-dot');
      titik.setAttribute('aria-label', 'Belum dibaca');
      baris.appendChild(titik);
    }
    return baris;
  }

  async function tandaiDanBuka(item) {
    try {
      await API.post('api/notifikasi_baca.php', { id: Number(item.id) });
      window.location.href = 'daftar_laporan.html?laporan=' + encodeURIComponent(item.id_pengaduan);
    } catch (error) {
      A.showToast(pesanGalat(error), 'error');
    }
  }

  function isiEmptyState(target) {
    const empty = buatElemen('div', 'reporter-notification-empty');
    empty.append(
      buatElemen('strong', '', 'Belum ada notifikasi'),
      buatElemen('p', '', 'Kami akan mengabari Anda saat laporan selesai atau dikembalikan.')
    );
    target.replaceChildren(empty);
  }

  function perbaruiBadge() {
    if (!bell) return;
    const badge = $('.reporter-notification-badge', bell);
    const button = $('.reporter-notification-toggle', bell);
    badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
    badge.hidden = unreadCount === 0;
    button.setAttribute('aria-label', unreadCount
      ? 'Notifikasi, ' + unreadCount + ' notifikasi belum dibaca'
      : 'Notifikasi, tidak ada notifikasi belum dibaca');
  }

  function tutupPanel(kembalikanFokus) {
    if (!bell) return;
    bell.classList.remove('is-open');
    const button = $('.reporter-notification-toggle', bell);
    const panel = $('.reporter-notification-panel', bell);
    button.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
    $('.reporter-notification-scrim', bell).hidden = true;
    if (kembalikanFokus) button.focus();
  }

  function renderPanel(items, errorText) {
    const list = $('.reporter-notification-list', bell);
    list.replaceChildren();
    if (errorText) {
      const error = buatElemen('div', 'reporter-notification-error', errorText);
      const retry = buatElemen('button', 'reporter-notification-retry', 'Coba lagi');
      retry.type = 'button';
      retry.addEventListener('click', muatPanel);
      error.appendChild(retry);
      list.appendChild(error);
    } else if (!items.length) {
      isiEmptyState(list);
    } else {
      items.forEach((item) => list.appendChild(buatItem(item)));
    }
    list.setAttribute('aria-busy', 'false');
  }

  async function muatPanel(silent) {
    if (!bell) return;
    if (panelLoading) {
      panelReloadPending = true;
      return;
    }
    panelLoading = true;
    const requestId = ++panelRequest;
    const list = $('.reporter-notification-list', bell);
    list.setAttribute('aria-busy', 'true');
    try {
      const items = await ambilNotifikasi(panelTab, 1, 5);
      if (requestId === panelRequest) renderPanel(items);
    } catch (error) {
      if (requestId === panelRequest && !silent) {
        renderPanel([], pesanGalat(error));
      }
    } finally {
      list.setAttribute('aria-busy', 'false');
      panelLoading = false;
      if (panelReloadPending) {
        panelReloadPending = false;
        muatPanel();
      }
    }
  }

  let bell = null;
  function buatLonceng(header) {
    bell = buatElemen('div', 'reporter-notification-root');
    bell.innerHTML =
      '<button type="button" class="reporter-notification-toggle" aria-label="Notifikasi" aria-expanded="false">' +
        '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path><path d="M10 21h4"></path>' +
        '</svg><span class="reporter-notification-badge" hidden></span></button>' +
      '<div class="reporter-notification-scrim" hidden></div>' +
      '<section class="reporter-notification-panel" aria-label="Notifikasi" hidden>' +
        '<header class="reporter-notification-heading"><h2>Notifikasi</h2>' +
          '<button type="button" class="reporter-notification-read-all">Tandai semua dibaca</button>' +
          '<button type="button" class="reporter-notification-close" aria-label="Tutup notifikasi">×</button></header>' +
        '<div class="reporter-notification-tabs" role="tablist" aria-label="Filter notifikasi">' +
          '<button type="button" role="tab" aria-selected="true" data-notification-tab="semua">Semua</button>' +
          '<button type="button" role="tab" aria-selected="false" data-notification-tab="belum">Belum dibaca</button></div>' +
        '<div class="reporter-notification-list" aria-live="polite" aria-busy="true"></div>' +
        '<a class="reporter-notification-all" href="notifikasi.html">Lihat semua notifikasi</a>' +
      '</section>';

    const status = $('.status-badge', header);
    if (status) header.insertBefore(bell, status);
    else header.appendChild(bell);

    const button = $('.reporter-notification-toggle', bell);
    const panel = $('.reporter-notification-panel', bell);
    button.addEventListener('click', () => {
      const open = panel.hidden;
      panel.hidden = !open;
      $('.reporter-notification-scrim', bell).hidden = !open;
      bell.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', String(open));
      if (open) muatPanel();
    });
    $('.reporter-notification-close', bell).addEventListener('click', () => tutupPanel(true));
    $('.reporter-notification-scrim', bell).addEventListener('click', () => tutupPanel(true));
    $('.reporter-notification-read-all', bell).addEventListener('click', tandaiSemua);
    bell.querySelectorAll('[data-notification-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        panelTab = tab.dataset.notificationTab;
        bell.querySelectorAll('[data-notification-tab]').forEach((item) =>
          item.setAttribute('aria-selected', String(item === tab)));
        panelRequest++;
        if (panelLoading) panelReloadPending = true;
        else muatPanel();
      });
    });

    document.addEventListener('click', (event) => {
      if (!bell.contains(event.target) && !panel.hidden) tutupPanel(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !panel.hidden) tutupPanel(true);
    });
    perbaruiBadge();
    muatPanel();
  }

  async function tandaiSemua() {
    try {
      await API.post('api/notifikasi_baca_semua.php', {});
      unreadCount = 0;
      perbaruiBadge();
      if (bell) await muatPanel();
      if (pageRoot) {
        pageNumber = 1;
        await muatHalaman(false);
      }
    } catch (error) {
      A.showToast(pesanGalat(error), 'error');
    }
  }

  let pageRoot = null;
  async function muatHalaman(tambah, silent) {
    if (!pageRoot) return;
    if (pageLoading) {
      pageReloadPending = true;
      return;
    }
    pageLoading = true;
    const list = $('#notifications-page-list', pageRoot);
    const more = $('#notifications-page-more', pageRoot);
    const requestId = ++pageRequest;
    if (!tambah) {
      pageNumber = 1;
      list.setAttribute('aria-busy', 'true');
    }
    more.disabled = true;
    try {
      const items = await ambilNotifikasi(pageTab, pageNumber, PAGE_SIZE);
      if (requestId !== pageRequest) return;
      if (!tambah) list.replaceChildren();
      if (!items.length && !tambah) {
        isiEmptyState(list);
      } else {
        items.forEach((item) => list.appendChild(buatItem(item)));
      }
      more.hidden = items.length < PAGE_SIZE;
      if (items.length) pageNumber++;
    } catch (error) {
      if (requestId === pageRequest && !silent) {
        if (!tambah) list.replaceChildren();
        const errorBox = buatElemen('div', 'reporter-notification-error', pesanGalat(error));
        const retry = buatElemen('button', 'reporter-notification-retry', 'Coba lagi');
        retry.type = 'button';
        retry.addEventListener('click', () => muatHalaman(tambah));
        errorBox.appendChild(retry);
        list.appendChild(errorBox);
        more.hidden = true;
      }
    } finally {
      if (requestId === pageRequest) {
        list.setAttribute('aria-busy', 'false');
        more.disabled = false;
      }
      pageLoading = false;
      if (pageReloadPending) {
        pageReloadPending = false;
        muatHalaman(false);
      }
    }
  }

  function initPage(root) {
    pageRoot = root;
    root.querySelectorAll('[data-notifications-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        pageTab = tab.dataset.notificationsTab;
        root.querySelectorAll('[data-notifications-tab]').forEach((item) =>
          item.setAttribute('aria-selected', String(item === tab)));
        pageRequest++;
        if (pageLoading) pageReloadPending = true;
        else muatHalaman(false);
      });
    });
    $('#notifications-page-read-all', root).addEventListener('click', tandaiSemua);
    $('#notifications-page-more', root).addEventListener('click', () => muatHalaman(true));
    muatHalaman(false);
  }

  function init() {
    const header = document.querySelector('.content-header');
    if (header) buatLonceng(header);
    const root = document.getElementById('notifications-page');
    if (root) initPage(root);

    window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (bell) muatPanel(true);
      if (pageRoot && !pageLoading && pageNumber <= 2) muatHalaman(false, true);
    }, 30000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (bell) muatPanel(true);
      if (pageRoot && !pageLoading && pageNumber <= 2) muatHalaman(false, true);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
