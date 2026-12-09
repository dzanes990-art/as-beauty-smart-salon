
import { createClient } from
'https://esm.sh/@supabase/supabase-js@2';

// AS BEAUTY - Supabase
const SUPABASE_URL = 'https://vemrllmgsdafuaydpjkl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_cQfhjU0OBPVJGFOo7fPgOQ_9OAhEoB_';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const loginForm = document.getElementById('loginForm');
const message = document.getElementById('message');

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

  message.textContent = 'جارٍ تسجيل الدخول...';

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
    message.textContent = error.message;
  }
});

async function getCount(table, filters = null) {
  let query = supabase
    .from(table)
    .select('*', { count: 'exact', head: true });

  if (filters) query = filters(query);

  const { count, error } = await query;

  if (error) throw error;

  return count ?? 0;
}

async function showDashboard() {
  message.textContent = 'جارٍ تحميل لوحة الإدارة...';

  try {
    const today = new Date().toISOString().slice(0, 10);

    const [
      customers,
      bookings,
      services,
      offers,
      loyalty
    ] = await Promise.all([
      getCount('customers'),
      getCount('bookings'),
      getCount('services'),
      getCount('offers', q => q
        .eq('is_active', true)
        .lte('start_date', today)
        .gte('end_date', today)),
      getCount('loyalty_cards')
    ]);

    // تحميل الحجوزات
    const { data: bookingList, error: bookingError } =
      await supabase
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
        .limit(20);

    if (bookingError) throw bookingError;

    // تحميل الزبونات
    const { data: customerList, error: customerError } =
      await supabase
        .from('customers')
        .select('id, full_name, phone')
        .order('full_name');

    if (customerError) throw customerError;

    // تحميل الخدمات
    const { data: serviceList, error: serviceError } =
      await supabase
        .from('services')
        .select('id, name_ar, price, duration_minutes')
        .eq('is_active', true)
        .order('name_ar');

    if (serviceError) throw serviceError;

    // تحميل بطاقات الولاء
    const { data: loyaltyList, error: loyaltyError } =
      await supabase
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
        .order('total_visits', { ascending: false });

    if (loyaltyError) throw loyaltyError;
    // تحميل عمليات الهدايا
const { data: rewardTransactions, error: rewardError } =
  await supabase
    .from('loyalty_transactions')
    .select('card_id, transaction_type');

if (rewardError) throw rewardError;

    // إنشاء بطاقات الولاء
const loyaltyCardsHTML = loyaltyList.map(card => {
  const customer = customerList.find(
    c => c.id === card.customer_id
  );

  const earnedRewards = rewardTransactions.filter(
    t => t.card_id === card.id &&
         t.transaction_type === 'reward'
  ).length;

  const redeemedRewards = rewardTransactions.filter(
    t => t.card_id === card.id &&
         t.transaction_type === 'reward_redeemed'
  ).length;

  const pendingRewards = earnedRewards - redeemedRewards;

  const hearts = [1, 2, 3, 4, 5].map(i =>
    `<span class="${i <= card.stamps ? 'earned' : ''}">♥</span>`
  ).join('');

  return `
    <div class="loyalty-card">
      <div class="customer-info">
        <strong>${customer?.full_name || 'زبونة'}</strong>

${
  customer?.id
    ? `<button
         onclick="deleteSalonCustomer('${customer.id}', '${(customer.full_name || '').replace(/'/g, "\\'")}')"
         style="background:#b42318;color:white;margin:5px;padding:8px;border:0;border-radius:6px;">
         🗑️ حذف الزبونة نهائيًا
       <button
  onclick="deleteSalonCustomer('${customer.id}')"
  style="background:#b42318;color:white;margin:5px;padding:8px;border:0;border-radius:6px;">
  🗑️ حذف الزبونة نهائيًا
</button>
}
        <span>عدد الزيارات: ${card.total_visits}</span>
        <span>الأختام: ${card.stamps} / 5</span>

        <button
          onclick="disableLoyaltyCard('${card.id}')"
          ${card.is_active ? '' : 'disabled'}>
          ${card.is_active ? '🔒 تعطيل البطاقة' : '⛔ البطاقة معطلة'}
        </button>
      </div>

      <div class="heart-stamps">${hearts}</div>

      <div class="reward-info">
        <strong>الهدايا المستحقة: ${pendingRewards}</strong>
        ${
          pendingRewards > 0
            ? `<button onclick="redeemReward('${card.id}')">
                🎁 تسليم الهدية
              </button>`
            : `<span>لا توجد هدايا مستحقة حاليًا</span>`
        }
      </div>

      ${
        card.is_active
          ? `<div class="qr-code">
              <img
                src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent('https://as-beauty-smart-salon.dzanes990.workers.dev/card.html?token=' + card.qr_token)}"
                alt="QR Code">
            </div>`
          : '<p>هذه البطاقة معطلة</p>'
      }
    </div>
  `;
}).join('');
       

    // حالات الحجوزات
    const statusNames = {
      pending: 'قيد الانتظار',
      confirmed: 'مؤكد',
      completed: 'مكتمل',
      cancelled: 'ملغى'
    };

    // جدول الحجوزات
    const bookingRows = bookingList.map(b => `
      <tr>
        <td>${b.customer?.full_name || 'غير معروف'}</td>
        <td>${b.customer?.phone || '--'}</td>
        <td>${b.service?.name_ar || 'غير معروف'}</td>
        <td>${b.booking_date}</td>
        <td>${b.start_time || '--'}</td>
        <td>${b.end_time || '--'}</td>
        <td>${statusNames[b.status] || b.status}</td>
        <td>
          <button type="button"
            onclick="updateBookingStatus('${b.id}', 'confirmed')">
            تأكيد
          </button>

          <button type="button"
            onclick="updateBookingStatus('${b.id}', 'completed')">
            مكتمل
          </button>

          <button type="button"
            onclick="updateBookingStatus('${b.id}', 'cancelled')">
            إلغاء
          </button>
        </td>
      </tr>
    `).join('');

    // عرض لوحة الإدارة
    document.getElementById('app').innerHTML = `
      <header class="topbar">
        <div class="brand">
          <span class="brand-icon">♡</span>
          <div>
            <h1>AS BEAUTY</h1>
            <p>SMART SALON</p>
          </div>
        </div>
        <button id="logoutBtn">تسجيل الخروج</button>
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
            <strong>${customers}</strong>
          </article>

          <article class="stat-card">
            <span>📅</span>
            <h3>الحجوزات</h3>
            <strong>${bookings}</strong>
          </article>

          <article class="stat-card">
            <span>💇‍♀️</span>
            <h3>الخدمات</h3>
            <strong>${services}</strong>
          </article>

          <article class="stat-card">
            <span>🎁</span>
            <h3>العروض النشطة</h3>
            <strong>${offers}</strong>
          </article>

          <article class="stat-card">
            <span>💗</span>
            <h3>بطاقات الولاء</h3>
            <strong>${loyalty}</strong>
          </article>
        </section>

        <h2 class="section-title">💗 بطاقات ولاء الزبونات</h2>

        <div class="loyalty-cards-list">
          ${loyaltyCardsHTML || '<p>لا توجد بطاقات ولاء حالياً</p>'}
        </div>

        <h2 class="section-title">📅 آخر الحجوزات</h2>

        <section class="dashboard-note">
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
              ${bookingRows || `
                <tr>
                  <td colspan="8">لا توجد حجوزات حالياً</td>
                </tr>
              `}
            </tbody>
          </table>
        </section>

        <section class="dashboard-note">
          <h3>＋ إنشاء حجز جديد</h3>

          <form id="bookingForm">

            <label>الزبونة</label>
            <select id="bookingCustomer" required>
              <option value="">اختاري الزبونة</option>
              <option value="new">＋ إضافة زبونة جديدة</option>
              ${customerList.map(c => `
                <option value="${c.id}">
                  ${c.full_name} - ${c.phone}
                </option>
              `).join('')}
            </select>

            <div id="newCustomerFields" hidden>
              <label>اسم الزبونة الجديدة</label>
              <input id="newCustomerName" type="text">

              <label>رقم الهاتف</label>
              <input id="newCustomerPhone" type="tel">
            </div>

            <label>الخدمة</label>
            <select id="bookingService" required>
              <option value="">اختاري الخدمة</option>
              ${serviceList.map(s => `
                <option value="${s.id}">
                  ${s.name_ar} - ${s.price} دج
                  (${s.duration_minutes} دقيقة)
                </option>
              `).join('')}
            </select>

            <label>تاريخ الحجز</label>
            <input id="bookingDate" type="date" required>

            <label>ساعة البداية</label>
            <input id="bookingTime" type="time" required>

            <label>ملاحظات</label>
            <textarea id="bookingNotes"></textarea>

            <button type="submit">تأكيد الحجز</button>
          </form>
        </section>

        <section class="dashboard-note">
          <h3>AS BEAUTY</h3>
          <p>جمالكِ يبدأ من هنا ♡</p>
          <p>تم الاتصال بقاعدة البيانات بنجاح.</p>
        </section>

      </main>
    `;

    message.textContent = '';

    // إضافة زبونة جديدة
    const bookingCustomer = document.getElementById('bookingCustomer');
    const newCustomerFields = document.getElementById('newCustomerFields');

    bookingCustomer.addEventListener('change', () => {
      const isNew = bookingCustomer.value === 'new';

      newCustomerFields.hidden = !isNew;

      document.getElementById('newCustomerName').required = isNew;
      document.getElementById('newCustomerPhone').required = isNew;
    });

    // إنشاء حجز
    document.getElementById('bookingForm').addEventListener('submit', async (e) => {
      e.preventDefault();

      const customerValue = bookingCustomer.value;

      const bookingData = {
        service_id: document.getElementById('bookingService').value,
        booking_date: document.getElementById('bookingDate').value,
        start_time: document.getElementById('bookingTime').value,
        notes: document.getElementById('bookingNotes').value
      };

      if (customerValue === 'new') {
        bookingData.customer = {
          full_name: document.getElementById('newCustomerName').value,
          phone: document.getElementById('newCustomerPhone').value
        };
      } else {
        bookingData.customer_id = customerValue;
      }

      const submitButton = e.target.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      submitButton.textContent = 'جارٍ إنشاء الحجز...';

      try {
        const result = await createBooking(bookingData);

        if (result) {
          await showDashboard();
        }
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = 'تأكيد الحجز';
      }
    });

    // تسجيل الخروج
    document.getElementById('logoutBtn')
      .addEventListener('click', async () => {
        await supabase.auth.signOut();
        window.location.reload();
      });

  } catch (error) {
    message.textContent =
      'تعذر تحميل لوحة الإدارة: ' + error.message;
  }
}

// إنشاء حجز جديد عبر الدالة الآمنة
async function createBooking(bookingData) {
  try {
    const { data, error } = await supabase.functions.invoke(
      'admin-create-booking',
      {
        body: bookingData
      }
    );

    if (error) {
      let details = error.message || 'خطأ غير معروف';

      if (error.context) {
        try {
          const response = await error.context.json();
          details = response.error || JSON.stringify(response);
        } catch {
          details = error.message;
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

    alert('تم إنشاء الحجز بنجاح');
    return data.booking;

  } catch (err) {
    alert('حدث خطأ: ' + err.message);
    return null;
  }
}

// تحديث حالة الحجز
window.updateBookingStatus = async function(bookingId, newStatus) {
  const { error } = await supabase
    .from('bookings')
    .update({ status: newStatus })
    .eq('id', bookingId);

  if (error) {
    alert('تعذر تحديث الحجز: ' + error.message);
    return;
  }

  if (newStatus === 'completed') {
    const { error: loyaltyError } = await supabase
      .rpc('add_loyalty_stamp', {
        p_booking_id: bookingId
      });

    if (loyaltyError) {
      alert('تم إكمال الحجز، لكن تعذرت إضافة نقطة الولاء: ' + loyaltyError.message);
      await showDashboard();
      return;
    }

    alert('تم إكمال الحجز وإضافة زيارة إلى بطاقة الولاء بنجاح 💗');
  } else {
    alert('تم تحديث حالة الحجز بنجاح');
  }

  await showDashboard();
};

// تسليم هدية الولاء
window.disableLoyaltyCard = async function(cardId) {
  const confirmed = confirm(
    'هل أنتِ متأكدة من تعطيل بطاقة هذه الزبونة؟'
  );

  if (!confirmed) return;

  try {
    const { data, error } = await supabase.rpc(
      'disable_loyalty_card',
      { p_card_id: cardId }
    );

    if (error) throw error;

    if (!data?.success) {
      throw new Error('تعذر تعطيل البطاقة');
    }

    alert('تم تعطيل البطاقة بنجاح 💗');
    await showDashboard();

  } catch (error) {
    alert('تعذر تعطيل البطاقة: ' + error.message);
  }
};


window.redeemReward = async function(cardId) {
  const confirmed = confirm(
    'هل أنتِ متأكدة من تسليم الهدية لهذه الزبونة؟ 🎁'
  );

  if (!confirmed) return;

  try {
    const { data, error } = await supabase.rpc(
      'redeem_loyalty_reward',
      { p_card_id: cardId }
    );

    if (error) throw error;

    if (!data?.success) {
      throw new Error('لم يتم تأكيد تسليم الهدية');
    }

    alert('تم تسجيل تسليم الهدية بنجاح 💗🎁');
    await showDashboard();

  } catch (error) {
    alert('تعذر تسليم الهدية: ' + error.message);
  }
};

window.deleteSalonCustomer = async function(customerId) {
  const confirmed = confirm(
    'تحذير! هل تريد حذف الزبونة نهائيًا مع جميع حجوزاتها وزياراتها وهداياها؟'
  );

  if (!confirmed) return;

  try {
    const { data, error } = await supabase.rpc(
      'delete_salon_customer',
      { p_customer_id: customerId }
    );

    if (error) throw error;

    if (!data?.success) {
      throw new Error('لم يتم تأكيد الحذف');
    }

    alert('تم حذف الزبونة بنجاح 💗');
    await showDashboard();

  } catch (error) {
    alert('خطأ أثناء الحذف: ' + error.message);
  }
};
