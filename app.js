
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ==========================================
// AS BEAUTY - SMART SALON
// Main application
// ==========================================

const SUPABASE_URL = 'https://vemrllmgsdafuaydpjkl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_cQfhjU0OBPVJGFOo7fPgOQ_9OAhEoB_';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const app = document.getElementById('app');
const loginForm = document.getElementById('loginForm');
const message = document.getElementById('message');

// ==========================================
// GENERAL HELPERS
// ==========================================

function showMessage(text, isError = false) {
  if (!message) return;

  message.textContent = text;
  message.style.color = isError ? '#b42318' : '#8d7882';
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[character]);
}

function formatDate(value) {
  if (!value) return '--';

  return escapeHTML(value);
}

function formatTime(value) {
  if (!value) return '--';

  return escapeHTML(String(value).slice(0, 5));
}

function showError(title, error) {
  console.error(title, error);
  alert(`${title}\n${error?.message || error || 'خطأ غير معروف'}`);
}

function getToday() {
  const now = new Date();
  const localDate = new Date(
    now.getTime() - now.getTimezoneOffset() * 60000
  );

  return localDate.toISOString().slice(0, 10);
}

// ==========================================
// LOGIN
// ==========================================

if (loginForm) {
  loginForm.addEventListener('submit', async event => {
    event.preventDefault();

    const email = document.getElementById('email')?.value.trim();
    const password = document.getElementById('password')?.value;

    if (!email || !password) {
      showMessage('يرجى إدخال البريد الإلكتروني وكلمة المرور', true);
      return;
    }

    const button = loginForm.querySelector('button[type="submit"]');

    if (button) {
      button.disabled = true;
      button.textContent = 'جارٍ تسجيل الدخول...';
    }

    showMessage('جارٍ التحقق من الحساب...');

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      const user = data.user;

      const { data: admin, error: adminError } = await supabase
        .from('salon_admins')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (adminError) throw adminError;

      if (!admin) {
        await supabase.auth.signOut();
        throw new Error('هذا الحساب ليس حساب إدارة معتمداً');
      }

      await showDashboard();

    } catch (error) {
      showMessage(error.message, true);

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'تسجيل الدخول';
      }
    }
  });
}

// ==========================================
// DATABASE COUNTS
// ==========================================

async function getCount(table, filters = null) {
  let query = supabase
    .from(table)
    .select('*', { count: 'exact', head: true });

  if (filters) {
    query = filters(query);
  }

  const { count, error } = await query;

  if (error) throw error;

  return count ?? 0;
}

// ==========================================
// LOAD DASHBOARD DATA
// ==========================================

async function loadDashboardData() {
  const today = getToday();

  const [
    customersCount,
    bookingsCount,
    servicesCount,
    offersCount,
    loyaltyCount
  ] = await Promise.all([
    getCount('customers'),
    getCount('bookings'),
    getCount('services'),
    getCount('offers', query => query
      .eq('is_active', true)
      .lte('start_date', today)
      .gte('end_date', today)),
    getCount('loyalty_cards')
  ]);

  const [
    bookingsResult,
    customersResult,
    servicesResult,
    loyaltyResult,
    transactionsResult
  ] = await Promise.all([

    supabase
      .from('bookings')
      .select(`
        id,
        booking_date,
        start_time,
        end_time,
        status,
        customer:customers!bookings_customer_id_fkey (
          full_name,
          phone
        ),
        service:services!bookings_service_id_fkey (
          name_ar
        )
      `)
      .order('booking_date', { ascending: false })
      .order('start_time', { ascending: false })
      .limit(20),

    supabase
      .from('customers')
      .select('id, full_name, phone')
      .order('full_name'),

    supabase
      .from('services')
      .select('id, name_ar, price, duration_minutes')
      .eq('is_active', true)
      .order('name_ar'),

    supabase
      .from('loyalty_cards')
      .select(`
        id,
        customer_id,
        qr_token,
        stamps,
        total_visits,
        rewards_earned,
        is_active
      `)
      .order('total_visits', { ascending: false }),

    supabase
      .from('loyalty_transactions')
      .select('card_id, transaction_type')
  ]);

  if (bookingsResult.error) throw bookingsResult.error;
  if (customersResult.error) throw customersResult.error;
  if (servicesResult.error) throw servicesResult.error;
  if (loyaltyResult.error) throw loyaltyResult.error;
  if (transactionsResult.error) throw transactionsResult.error;

  return {
    counts: {
      customers: customersCount,
      bookings: bookingsCount,
      services: servicesCount,
      offers: offersCount,
      loyalty: loyaltyCount
    },
    bookings: bookingsResult.data || [],
    customers: customersResult.data || [],
    services: servicesResult.data || [],
    loyaltyCards: loyaltyResult.data || [],
    transactions: transactionsResult.data || []
  };
}

// ==========================================
// LOYALTY CARDS HTML
// ==========================================


function renderLoyaltyCards(cards, customers, transactions) {
  if (!cards.length) {
    return '<p class="empty-state">لا توجد بطاقات ولاء حالياً</p>';
  }

  return cards.map(card => {
    const customer = customers.find(
      item => item.id === card.customer_id
    );

    const earnedRewards = transactions.filter(item =>
      item.card_id === card.id &&
      item.transaction_type === 'reward'
    ).length;

    const redeemedRewards = transactions.filter(item =>
      item.card_id === card.id &&
      item.transaction_type === 'reward_redeemed'
    ).length;

    const pendingRewards = Math.max(
      0,
      earnedRewards - redeemedRewards
    );

    const stamps = Math.max(
      0,
      Math.min(Number(card.stamps) || 0, 5)
    );

    
const hearts = [1, 2, 3, 4, 5].map(number => `
  <span class="${number <= stamps ? 'earned' : 'unearned'}">
    ${number <= stamps ? '♥' : '♡'}
  </span>
`).join('');
  

    const customerName = escapeHTML(
      customer?.full_name || 'زبونة'
    );

    const customerId = customer?.id || '';

    const qrUrl = card.qr_token
      ? 'https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=' +
        encodeURIComponent(
          'https://as-beauty-smart-salon.dzanes990.workers.dev/card.html?token=' +
          card.qr_token
        )
      : '';

    return `
      <div class="loyalty-card-layout">

        <article class="loyalty-card">

          <div class="heart-stamps">
            ${hearts}
          </div>

          ${
            card.is_active && qrUrl
              ? `
                <div class="qr-code">
                  <img src="${escapeHTML(qrUrl)}"
                       alt="QR Code"
                       loading="lazy">
                </div>
              `
              : '<p class="disabled-card-message">البطاقة معطلة</p>'
          }

        </article>

        <aside class="loyalty-side-panel">

          
<div class="customer-info">

  ${
    pendingRewards > 0
      ? `
        <div class="reward-celebration">
          <div class="reward-message">
            🎊 مبروك! 🎊
          </div>
          <div class="reward-subtitle">
            حصلتِ على خدمة مجانية 🎁
          </div>
          <div class="reward-confetti">🎉 ✨ 🎊 💖 🌟</div>
        </div>
      `
      : ''
  }

  <strong>${customerName}</strong>
  

            <span>عدد الزيارات: ${Number(card.total_visits) || 0}</span>

            <span>الأختام: ${stamps} / 5</span>

            <span>الهدايا المستحقة: ${pendingRewards}</span>

            ${
              customerId
                ? `
                  <button
                    type="button"
                    data-action="delete-customer"
                    data-id="${escapeHTML(customerId)}"
                    class="danger-button">
                    🗑️ حذف الزبونة
                  </button>
                `
                : ''
            }

            <button
              type="button"
              data-action="disable-card"
              data-id="${escapeHTML(card.id)}"
              ${card.is_active ? '' : 'disabled'}>
              ${card.is_active ? '🔒 تعطيل البطاقة' : '⛔ البطاقة معطلة'}
            </button>

            ${
              pendingRewards > 0
                ? `
                  <button
                    type="button"
                    data-action="redeem-reward"
                    data-id="${escapeHTML(card.id)}">
                    🎁 تسليم الهدية
                  </button>
                `
                : ''
            }

          </div>

        </aside>

      </div>
    `;
  }).join('');
                   }


// ==========================================
// BOOKINGS HTML
// ==========================================

const statusNames = {
  pending: 'قيد الانتظار',
  confirmed: 'مؤكد',
  completed: 'مكتمل',
  cancelled: 'ملغى'
};

function renderBookings(bookings) {
  if (!bookings.length) {
    return `
      <tr>
        <td colspan="8">لا توجد حجوزات حالياً</td>
      </tr>
    `;
  }

  return bookings.map(booking => {
    const customerName = escapeHTML(
      booking.customer?.full_name || 'غير معروف'
    );

    const phone = escapeHTML(
      booking.customer?.phone || '--'
    );

    const serviceName = escapeHTML(
      booking.service?.name_ar || 'غير معروف'
    );

    const status = statusNames[booking.status] ||
      escapeHTML(booking.status);

    return `
      <tr>
        <td>${customerName}</td>
        <td>${phone}</td>
        <td>${serviceName}</td>
        <td>${formatDate(booking.booking_date)}</td>
        <td>${formatTime(booking.start_time)}</td>
        <td>${formatTime(booking.end_time)}</td>
        <td>${status}</td>

        <td class="booking-actions">

          <button
            type="button"
            data-action="booking-status"
            data-id="${escapeHTML(booking.id)}"
            data-status="confirmed">
            تأكيد
          </button>

          <button
            type="button"
            data-action="booking-status"
            data-id="${escapeHTML(booking.id)}"
            data-status="completed">
            مكتمل
          </button>

          <button
            type="button"
            data-action="booking-status"
            data-id="${escapeHTML(booking.id)}"
            data-status="cancelled">
            إلغاء
          </button>

        </td>
      </tr>
    `;
  }).join('');
}

// ==========================================
// NEW BOOKING FORM HTML
// ==========================================

function renderCustomerOptions(customers) {
  return customers.map(customer => `
    <option value="${escapeHTML(customer.id)}">
      ${escapeHTML(customer.full_name)}
      - ${escapeHTML(customer.phone)}
    </option>
  `).join('');
}

function renderServiceOptions(services) {
  return services.map(service => `
    <option value="${escapeHTML(service.id)}">
      ${escapeHTML(service.name_ar)}
      - ${Number(service.price) || 0} دج
      (${Number(service.duration_minutes) || 0} دقيقة)
    </option>
  `).join('');
}

// ==========================================
// DISPLAY DASHBOARD
// ==========================================

async function showDashboard() {
  showMessage('جارٍ تحميل لوحة الإدارة...');

  try {
    const data = await loadDashboardData();

    const loyaltyHTML = renderLoyaltyCards(
      data.loyaltyCards,
      data.customers,
      data.transactions
    );

    const bookingsHTML = renderBookings(data.bookings);

    app.innerHTML = `
      <header class="topbar">
        <div class="brand">
          <span class="brand-icon">♡</span>

          <div>
            <h1>AS BEAUTY</h1>
            <p>SMART SALON</p>
          </div>
        </div>

        <button id="logoutBtn" type="button">
          تسجيل الخروج
        </button>
      </header>

      <main class="dashboard" dir="rtl">

        <section class="welcome">
          <h2>مرحباً بكِ في AS BEAUTY ♡</h2>
          <p>لوحة إدارة الصالون</p>
        </section>

        <h2 class="section-title">نظرة عامة</h2>

        <section class="stats-grid">

          <article class="stat-card">
            <span>👩‍🦰</span>
            <h3>الزبونات</h3>
            <strong>${data.counts.customers}</strong>
          </article>

          <article class="stat-card">
            <span>📅</span>
            <h3>الحجوزات</h3>
            <strong>${data.counts.bookings}</strong>
          </article>

          <article class="stat-card">
            <span>💇‍♀️</span>
            <h3>الخدمات</h3>
            <strong>${data.counts.services}</strong>
          </article>

          <article class="stat-card">
            <span>🎁</span>
            <h3>العروض النشطة</h3>
            <strong>${data.counts.offers}</strong>
          </article>

          <article class="stat-card">
            <span>💗</span>
            <h3>بطاقات الولاء</h3>
            <strong>${data.counts.loyalty}</strong>
          </article>

        </section>

        <h2 class="section-title">
          💗 بطاقات ولاء الزبونات
        </h2>

        <section class="loyalty-cards-list">
          ${loyaltyHTML}
        </section>

        <h2 class="section-title">
          📅 آخر الحجوزات
        </h2>

        <section class="dashboard-note table-container">
          <table>
            <thead>
              <tr>
                <th>اسم الزبونة</th>
                <th>رقم الهاتف</th>
                <th>الخدمة</th>
                <th>التاريخ</th>
                <th>البداية</th>
                <th>النهاية</th>
                <th>الحالة</th>
                <th>الإجراءات</th>
              </tr>
            </thead>

            <tbody>
              ${bookingsHTML}
            </tbody>
          </table>
        </section>

        <section class="dashboard-note booking-section">

          <h3>＋ إنشاء حجز جديد</h3>

          <form id="bookingForm">

            <label for="bookingCustomer">الزبونة</label>

            <select id="bookingCustomer" required>
              <option value="">اختاري الزبونة</option>
              <option value="new">＋ إضافة زبونة جديدة</option>
              ${renderCustomerOptions(data.customers)}
            </select>

            <div id="newCustomerFields" hidden>

              <label for="newCustomerName">
                اسم الزبونة الجديدة
              </label>

              <input
                id="newCustomerName"
                type="text"
                placeholder="اسم الزبونة">

              <label for="newCustomerPhone">
                رقم الهاتف
              </label>

              <input
                id="newCustomerPhone"
                type="tel"
                placeholder="رقم الهاتف">

            </div>

            <label for="bookingService">الخدمة</label>

            <select id="bookingService" required>
              <option value="">اختاري الخدمة</option>
              ${renderServiceOptions(data.services)}
            </select>

            <label for="bookingDate">تاريخ الحجز</label>

            <input
              id="bookingDate"
              type="date"
              min="${getToday()}"
              required>

            <label for="bookingTime">ساعة البداية</label>

            <input
              id="bookingTime"
              type="time"
              required>

            <label for="bookingNotes">ملاحظات</label>

            <textarea
              id="bookingNotes"
              rows="3"
              placeholder="ملاحظات إضافية..."></textarea>

            <button type="submit">
              تأكيد الحجز
            </button>

          </form>

        </section>

        <section class="dashboard-note salon-footer">
          <h3>AS BEAUTY</h3>
          <p>جمالكِ يبدأ من هنا ♡</p>
          <p>تم الاتصال بقاعدة البيانات بنجاح.</p>
        </section>

      </main>
    `;

    setupDashboardEvents();

  } catch (error) {
    console.error('Dashboard error:', error);

    if (message) {
      message.textContent =
        'تعذر تحميل لوحة الإدارة: ' + error.message;
    } else {
      alert('تعذر تحميل لوحة الإدارة: ' + error.message);
    }
  }
}

// ==========================================
// DASHBOARD EVENTS
// ==========================================

function setupDashboardEvents() {
  const customerSelect = document.getElementById('bookingCustomer');
  const newCustomerFields = document.getElementById('newCustomerFields');

  customerSelect.addEventListener('change', () => {
    const isNew = customerSelect.value === 'new';

    newCustomerFields.hidden = !isNew;

    document.getElementById('newCustomerName').required = isNew;
    document.getElementById('newCustomerPhone').required = isNew;
  });

  document.getElementById('bookingForm')
    .addEventListener('submit', handleBookingSubmit);

  document.getElementById('logoutBtn')
    .addEventListener('click', logout);

  // Event delegation for dashboard action buttons
  app.addEventListener('click', handleDashboardAction);
}

// ==========================================
// CREATE BOOKING
// ==========================================

async function handleBookingSubmit(event) {
  event.preventDefault();

  const customerValue =
    document.getElementById('bookingCustomer').value;

  const bookingData = {
    service_id: document.getElementById('bookingService').value,
    booking_date: document.getElementById('bookingDate').value,
    start_time: document.getElementById('bookingTime').value,
    notes: document.getElementById('bookingNotes').value.trim()
  };

  if (!customerValue) {
    alert('يرجى اختيار الزبونة');
    return;
  }

  if (customerValue === 'new') {
    bookingData.customer = {
      full_name: document.getElementById('newCustomerName').value.trim(),
      phone: document.getElementById('newCustomerPhone').value.trim()
    };

    if (!bookingData.customer.full_name ||
        !bookingData.customer.phone) {
      alert('يرجى إدخال اسم الزبونة ورقم هاتفها');
      return;
    }

  } else {
    bookingData.customer_id = customerValue;
  }

  const button = event.target.querySelector('button[type="submit"]');

  button.disabled = true;
  button.textContent = 'جارٍ إنشاء الحجز...';

  try {
    const result = await createBooking(bookingData);

    if (result) {
      await showDashboard();
    }

  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.textContent = 'تأكيد الحجز';
    }
  }
}

async function createBooking(bookingData) {
  try {
    const { data, error } = await supabase.functions.invoke(
      'admin-create-booking',
      { body: bookingData }
    );

    if (error) {
      let details = error.message || 'خطأ غير معروف';

      if (error.context) {
        try {
          const response = await error.context.json();
          details = response.error || JSON.stringify(response);
        } catch {
          // Keep the original error message
        }
      }

      alert('فشل إنشاء الحجز:\n' + details);
      return null;
    }

    if (data?.error) {
      alert('فشل إنشاء الحجز:\n' + data.error);
      return null;
    }

    if (!data?.booking) {
      alert('لم يرجع الخادم بيانات الحجز.');
      return null;
    }

    alert('تم إنشاء الحجز بنجاح 💗');
    return data.booking;

  } catch (error) {
    showError('حدث خطأ أثناء إنشاء الحجز:', error);
    return null;
  }
}

// ==========================================
// DASHBOARD BUTTON ACTIONS
// ==========================================


async function handleDashboardAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const action = button.dataset.action;
  const id = button.dataset.id;

  if (!id) return;

  try {
    button.disabled = true;

    // تغيير حالة الحجز
    if (action === 'booking-status') {
      const newStatus = button.dataset.status;

      const { error } = await supabase
        .from('bookings')
        .update({ status: newStatus })
        .eq('id', id);

      if (error) throw error;

      if (newStatus === 'completed') {
        const { error: loyaltyError } = await supabase
          .rpc('add_loyalty_stamp', {
            p_booking_id: id
          });

        if (loyaltyError) {
          alert(
            'تم إكمال الحجز، لكن تعذرت إضافة ختم الولاء: ' +
            loyaltyError.message
          );
        } else {
          alert('تم إكمال الحجز وإضافة ختم الولاء 💗');
        }
      } else {
        alert('تم تحديث حالة الحجز بنجاح');
      }

      await showDashboard();
      return;
    }

    // تعطيل بطاقة الولاء
    if (action === 'disable-card') {
      const confirmed = confirm(
        'هل تريد تعطيل بطاقة الولاء هذه؟'
      );

      if (!confirmed) return;

      const { data, error } = await supabase.rpc(
        'disable_loyalty_card',
        { p_card_id: id }
      );

      if (error) throw error;

      if (!data?.success) {
        throw new Error('تعذر تعطيل البطاقة');
      }

      alert('تم تعطيل البطاقة بنجاح 💗');
      await showDashboard();
      return;
    }

    // تسليم الهدية
    if (action === 'redeem-reward') {
      const confirmed = confirm(
        'هل تم تسليم الهدية لهذه الزبونة؟'
      );

      if (!confirmed) return;

      const { data, error } = await supabase.rpc(
        'redeem_loyalty_reward',
        { p_card_id: id }
      );

      if (error) throw error;

      if (!data?.success) {
        throw new Error('لم يتم تسجيل تسليم الهدية');
      }

      alert('تم تسجيل تسليم الهدية بنجاح 🎁');
      await showDashboard();
      return;
    }

    // حذف زبونة
    if (action === 'delete-customer') {
      const confirmed = confirm(
        'تحذير: هل تريد حذف هذه الزبونة نهائياً؟ ' +
        'سيتم حذف بيانات حجوزاتها وبطاقة ولائها أيضاً.'
      );

      if (!confirmed) return;

      const { data, error } = await supabase.rpc(
        'delete_salon_customer',
        { p_customer_id: id }
      );

      if (error) throw error;

      if (!data?.success) {
        throw new Error('لم يتم تأكيد حذف الزبونة');
      }

      alert('تم حذف الزبونة بنجاح');
      await showDashboard();
      return;
    }

  } catch (error) {
    showError('حدث خطأ أثناء تنفيذ العملية:', error);

  } finally {
    if (button.isConnected) {
      button.disabled = false;
    }
  }
}

// ==========================================
// LOGOUT
// ==========================================

async function logout() {
  try {
    const { error } = await supabase.auth.signOut();

    if (error) throw error;

    window.location.reload();

  } catch (error) {
    showError('تعذر تسجيل الخروج:', error);
  }
}

// ==========================================
// PREVENT DUPLICATE EVENT LISTENERS
// ==========================================

if (app && !app.dataset.actionsBound) {
  app.dataset.actionsBound = 'true';
}


// AS BEAUTY - Customer Portal Navigation

const customerPortalBtn = document.getElementById('customerPortalBtn');
const customerScreen = document.getElementById('customerScreen');
const customerBackBtn = document.getElementById('customerBackBtn');

if (customerPortalBtn && customerScreen) {
  customerPortalBtn.addEventListener('click', () => {
    customerScreen.style.display = 'block';
    customerScreen.scrollIntoView({ behavior: 'smooth' });
  });
}

if (customerBackBtn && customerScreen) {
  customerBackBtn.addEventListener('click', () => {
    customerScreen.style.display = 'none';
    customerPortalBtn.scrollIntoView({ behavior: 'smooth' });
  });
}

// AS BEAUTY - Customer QR Page

const customerUrlParams = new URLSearchParams(window.location.search);

if (customerUrlParams.get('page') === 'customer') {
  const adminPage = document.getElementById('adminPage');
  const customerScreen = document.getElementById('customerScreen');
  const customerEntry = document.querySelector('.customer-entry');
  const customerBackBtn = document.getElementById('customerBackBtn');

  if (adminPage) {
    adminPage.style.display = 'none';
  }

  if (customerEntry) {
    customerEntry.style.display = 'none';
  }

  if (customerScreen) {
    customerScreen.style.display = 'block';
  }

  if (customerBackBtn) {
    customerBackBtn.style.display = 'none';
  }
}


