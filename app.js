
import { createClient } from
'https://esm.sh/@supabase/supabase-js@2';

// AS BEAUTY - Supabase Connection

const SUPABASE_URL = 'https://vemrllmgsdafuaydpjkl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_cQfhjU0OBPVJGFOo7fPgOQ_9OAhEoB_';

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const loginForm = document.getElementById('loginForm');
const message = document.getElementById('message');

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

  message.textContent = 'جارٍ التحقق من بيانات الدخول...';

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    const user = data.user;

    const { data: admin, error: adminError } =
      await supabase
        .from('salon_admins')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();

    if (adminError) {
  console.error('Admin check error:', adminError);
  await supabase.auth.signOut();
  throw new Error('خطأ في التحقق: ' + adminError.message);
}

if (!admin) {
  await supabase.auth.signOut();
  throw new Error('لم يتم العثور على حساب الإدارة لهذا المستخدم');
}

    message.textContent = 'تم تسجيل الدخول بنجاح!';

    // Dashboard will be added in the next stage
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

      <main>
        <section class="welcome">
          <h2>مرحباً بكِ في AS BEAUTY</h2>
          <p>تم تسجيل دخول الإدارة بنجاح</p>
        </section>

        <section class="login-card">
          <h2>لوحة الإدارة</h2>
          <p>سيتم تجهيز الإحصائيات والحجوزات وإدارة الزبونات هنا.</p>
        </section>
      </main>
    `;

    document.getElementById('logoutBtn').addEventListener('click', async () => {
      await supabase.auth.signOut();
      window.location.reload();
    });

  } catch (error) {
    message.textContent = error.message || 'حدث خطأ أثناء تسجيل الدخول';
  }
});
      
