
import { createClient } from
'https://esm.sh/@supabase/supabase-js@2';

// AS BEAUTY - Supabase
const SUPABASE_URL = 'https://vemrllmgsdafuaydpjkl.supabase.co/rest/v1/';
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

        <section class="dashboard-note">
          <h3>AS BEAUTY</h3>
          <p>جمالكِ يبدأ من هنا</p>
          <p>تم الاتصال بقاعدة البيانات بنجاح.</p>
        </section>
      </main>
    `;

    message.textContent = '';

    document.getElementById('logoutBtn')
      .addEventListener('click', async () => {
        await supabase.auth.signOut();
        window.location.reload();
      });

  } catch (error) {
    message.textContent =
      'تعذر تحميل الإحصائيات: ' + error.message;
  }
}
