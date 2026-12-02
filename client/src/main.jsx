// Kirish nuqtasi: sessiyani tekshiradi → kirish sahnasi yoki ilova qobig'i
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { api } from './lib/api.js';
import { btn } from './lib/cn.js';
import { Cosmos } from './lib/cosmos.js';
import Login from './Login.jsx';
import Shell from './Shell.jsx';
import { OverlayHost, toast } from './components/overlays.jsx';

if (localStorage.getItem('theone:calm') === '1') document.documentElement.classList.add('calm');

const cosmos = new Cosmos(document.getElementById('cosmos'));
// Shriftlar zarrachali matnlar uchun kerak
const fontsReady = Promise.race([
  Promise.all([document.fonts.load('800 100px Unbounded'), document.fonts.load('700 100px Unbounded')]),
  new Promise((r) => setTimeout(r, 2500)),
]).catch(() => {});

function Root() {
  // screen: 'boot' | 'login' | 'app' | 'fatal'
  const [st, setSt] = useState({ screen: 'boot' });

  const showLogin = async ({ expired = false } = {}) => {
    const pub = await api.get('/api/public').catch(() => ({}));
    await fontsReady;
    document.title = 'The-One — Sign in';
    setSt((s) => ({ screen: 'login', pub, n: (s.n || 0) + 1 }));
    if (expired) toast('Session expired', { type: 'info', sub: 'Please sign in again' });
  };

  useEffect(() => {
    (async () => {
      try {
        const session = await api.get('/api/me');
        await fontsReady;
        setSt({ screen: 'app', session });
      } catch (e) {
        if (e.status === 401) showLogin();
        else setSt({ screen: 'fatal', error: e });
      }
    })();
  }, []);

  if (st.screen === 'login') {
    return (
      <>
        <Login key={st.n} cosmos={cosmos} publicInfo={st.pub} onSuccess={(session) => setSt({ screen: 'app', session, entering: true })} />
        <OverlayHost />
      </>
    );
  }
  if (st.screen === 'app') {
    return <Shell key={st.session.user.id} session={st.session} cosmos={cosmos} entering={st.entering} onLogout={showLogin} />;
  }
  if (st.screen === 'fatal') {
    return (
      <div className="grid justify-items-center gap-2.5 px-5 py-20 text-center">
        <h1 className="mt-4 font-display text-2xl font-semibold">Can't reach the server</h1>
        <p className="text-fg-2">{String(st.error?.message || '')}</p>
        <button className={btn({ variant: 'primary' })} onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
  return null;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
