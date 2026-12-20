import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { CODE_LENGTH, normalizeCode } from '@shared/index.js';
import { useApp, useSyncState } from '../lib/app.jsx';
import { Page, TopBar } from '../components/ui.jsx';

export default function JoinGroup() {
  const { engine } = useApp();
  const { status } = useSyncState();
  const params = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(normalizeCode(params.code ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const autoTried = useRef(false);

  async function join(value = code) {
    setError('');
    if (value.length !== CODE_LENGTH) return setError(`Group codes have ${CODE_LENGTH} characters`);
    setBusy(true);
    try {
      const groupId = await engine.join(value);
      navigate(`/g/${groupId}`, { replace: true });
    } catch (err) {
      setError(err.status === 404 ? 'No group has that code. Check it with the friend who shared it.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  // Opening an invite link (/join/ABC234) joins straight away.
  useEffect(() => {
    if (params.code && !autoTried.current && normalizeCode(params.code).length === CODE_LENGTH) {
      autoTried.current = true;
      join(normalizeCode(params.code));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  return (
    <>
      <TopBar title="Join a group" back="/" />
      <Page>
        <form
          className="px-4 pt-8"
          onSubmit={(e) => {
            e.preventDefault();
            join();
          }}
        >
          <label htmlFor="code" className="text-2xl font-bold">
            Enter the group code
          </label>
          <p className="mt-1 text-ink-soft">Ask the friend who made the group. They'll find it under Settings, then Share.</p>
          <input
            id="code"
            className="input num mt-5 text-center text-3xl font-bold tracking-[0.35em] uppercase"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder="ABC234"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck="false"
            inputMode="text"
            maxLength={CODE_LENGTH + 2}
            autoFocus={!params.code}
          />
          {status === 'offline' && (
            <p className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
              <WifiOff size={16} aria-hidden="true" /> Joining needs internet once. After that the group works offline.
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-owe/10 px-3 py-2 font-semibold text-owe">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary mt-6 w-full py-3.5" disabled={busy || code.length !== CODE_LENGTH}>
            {busy ? 'Joining…' : 'Join group'}
          </button>
        </form>
      </Page>
    </>
  );
}
