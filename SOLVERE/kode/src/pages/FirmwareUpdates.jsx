import { useCallback, useEffect, useState } from 'react';
import SparkMD5 from 'spark-md5';
import { supabase } from '../lib/supabase';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Download,
  FileUp,
  LogOut,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';

const BUCKET = 'firmware';
const MANIFEST_PATH = 'manifest.json';

function compareVersion(a, b) {
  const left = String(a).split('.').map(Number);
  const right = String(b).split('.').map(Number);
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    const leftPart = Number.isFinite(left[index]) ? left[index] : 0;
    const rightPart = Number.isFinite(right[index]) ? right[index] : 0;
    if (leftPart !== rightPart) return leftPart - rightPart;
  }
  return 0;
}

async function calculateMd5(file) {
  const buffer = await file.arrayBuffer();
  return SparkMD5.ArrayBuffer.hash(buffer);
}

export default function FirmwareUpdates() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [updates, setUpdates] = useState([]);
  const [version, setVersion] = useState('');
  const [notes, setNotes] = useState('');
  const [firmwareFile, setFirmwareFile] = useState(null);
  const [editingVersion, setEditingVersion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  const showMessage = useCallback((text, type = 'info') => {
    setMessage(text);
    setMessageType(type);
  }, []);

  const loadManifest = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = supabase.storage.from(BUCKET).getPublicUrl(MANIFEST_PATH);
      const response = await fetch(`${data.publicUrl}?t=${Date.now()}`, { cache: 'no-store' });

      if (response.status === 404 || !response.ok) {
        setUpdates([]);
        return;
      }

      const manifest = await response.json();
      setUpdates(
        (Array.isArray(manifest.updates) ? manifest.updates : [])
          .sort((a, b) => compareVersion(b.version, a.version))
      );
    } catch (error) {
      showMessage(`Gagal memuat manifest: ${error.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [showMessage]);

  useEffect(() => {
    if (session) {
      const timer = window.setTimeout(loadManifest, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [session, loadManifest]);

  const saveManifest = async (nextUpdates) => {
    const manifest = JSON.stringify(
      { updates: [...nextUpdates].sort((a, b) => compareVersion(a.version, b.version)) },
      null,
      2
    );
    const file = new Blob([manifest], { type: 'application/json' });
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(MANIFEST_PATH, file, { upsert: true, contentType: 'application/json' });

    if (error) throw error;
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setSaving(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setSaving(false);

    if (error) showMessage(`Login gagal: ${error.message}`, 'error');
  };

  const resetForm = () => {
    setVersion('');
    setNotes('');
    setFirmwareFile(null);
    setEditingVersion(null);
    const input = document.getElementById('firmware-file');
    if (input) input.value = '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const cleanVersion = version.trim();

    if (!/^\d+(\.\d+)+$/.test(cleanVersion)) {
      showMessage('Format versi harus berupa angka, contoh 1.12 atau 1.13.1.', 'error');
      return;
    }
    if (!editingVersion && !firmwareFile) {
      showMessage('Pilih file firmware .bin.', 'error');
      return;
    }

    setSaving(true);
    showMessage('Menyiapkan firmware dan manifest...', 'info');

    try {
      const existing = updates.find((item) => item.version === editingVersion);
      let url = existing?.url;
      let md5 = existing?.md5;
      let fileName = existing?.file;

      if (firmwareFile) {
        if (!firmwareFile.name.toLowerCase().endsWith('.bin')) {
          throw new Error('File firmware harus berekstensi .bin');
        }

        md5 = await calculateMd5(firmwareFile);
        fileName = `solvere-${cleanVersion}.bin`;
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(fileName, firmwareFile, {
            upsert: true,
            contentType: 'application/octet-stream',
          });
        if (uploadError) throw uploadError;

        const { data } = supabase.storage.from(BUCKET).getPublicUrl(fileName);
        url = data.publicUrl;
      }

      const nextItem = {
        version: cleanVersion,
        notes: notes.trim() || `Pembaruan firmware SOLVERE versi ${cleanVersion}.`,
        url,
        md5,
        file: fileName,
        published_at: new Date().toISOString(),
      };

      const nextUpdates = updates
        .filter((item) => item.version !== editingVersion && item.version !== cleanVersion)
        .concat(nextItem);

      await saveManifest(nextUpdates);
      setUpdates(nextUpdates.sort((a, b) => compareVersion(b.version, a.version)));
      resetForm();
      showMessage(`Firmware ${cleanVersion} berhasil dipublikasikan.`, 'success');
    } catch (error) {
      showMessage(`Gagal menyimpan firmware: ${error.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (item) => {
    setEditingVersion(item.version);
    setVersion(item.version);
    setNotes(item.notes || '');
    setFirmwareFile(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Hapus firmware versi ${item.version} dari daftar update?`)) return;

    setSaving(true);
    try {
      const nextUpdates = updates.filter((update) => update.version !== item.version);
      await saveManifest(nextUpdates);

      const objectName = item.file || item.url?.split('/').pop();
      if (objectName) {
        const { error } = await supabase.storage.from(BUCKET).remove([objectName]);
        if (error) throw error;
      }

      setUpdates(nextUpdates);
      showMessage(`Firmware ${item.version} berhasil dihapus.`, 'success');
    } catch (error) {
      showMessage(`Gagal menghapus firmware: ${error.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !session) {
    return <div className="flex justify-center py-20"><div className="loading" /></div>;
  }

  if (!session) {
    return (
      <div className="max-w-md mx-auto mt-10 card">
        <div className="flex items-center gap-3 mb-6">
          <Cpu className="text-primary" />
          <div>
            <h2 className="text-xl font-semibold">Developer Firmware</h2>
            <p className="text-sm text-gray-400">Login Supabase diperlukan untuk mengelola update.</p>
          </div>
        </div>
        {message && <Message type={messageType}>{message}</Message>}
        <form onSubmit={handleLogin} className="space-y-4 mt-4">
          <div>
            <label className="block text-sm mb-2">Email developer</label>
            <input className="input-field" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </div>
          <div>
            <label className="block text-sm mb-2">Password</label>
            <input className="input-field" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </div>
          <button className="btn-primary w-full" disabled={saving}>{saving ? 'Masuk...' : 'Masuk'}</button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">Firmware Updates</h2>
          <p className="text-sm text-gray-400 mt-1">Kelola file firmware dan daftar update portal ESP32.</p>
        </div>
        <button className="btn-outline flex items-center gap-2" onClick={() => supabase.auth.signOut()}>
          <LogOut size={17} /> Keluar
        </button>
      </div>

      {message && <Message type={messageType}>{message}</Message>}

      <section className="card">
        <div className="flex items-center gap-3 mb-5">
          <FileUp className="text-primary" />
          <h3 className="text-lg font-semibold">{editingVersion ? `Edit versi ${editingVersion}` : 'Publikasikan firmware baru'}</h3>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm mb-2">Versi</label>
              <input className="input-field" placeholder="1.12" value={version} onChange={(event) => setVersion(event.target.value)} required />
            </div>
            <div>
              <label className="block text-sm mb-2">File firmware .bin {editingVersion && '(opsional)'}</label>
              <input id="firmware-file" className="input-field" type="file" accept=".bin,application/octet-stream" onChange={(event) => setFirmwareFile(event.target.files?.[0] || null)} />
            </div>
          </div>
          <div>
            <label className="block text-sm mb-2">Deskripsi update</label>
            <textarea className="input-field min-h-28 resize-y" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Perubahan dan perbaikan pada versi ini." />
          </div>
          <div className="flex flex-wrap gap-3">
            <button className="btn-primary flex items-center gap-2" disabled={saving}>
              <FileUp size={17} /> {saving ? 'Memproses...' : editingVersion ? 'Simpan Perubahan' : 'Publikasikan Update'}
            </button>
            {editingVersion && <button type="button" className="btn-outline" onClick={resetForm}>Batal Edit</button>}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-lg font-semibold">Update tersedia</h3>
            <p className="text-sm text-gray-400">Versi terbaru akan tampil paling atas.</p>
          </div>
          <button className="btn-outline p-2" title="Muat ulang" onClick={loadManifest}><RefreshCw size={18} /></button>
        </div>

        {loading ? <div className="flex justify-center py-10"><div className="loading" /></div> : updates.length === 0 ? (
          <p className="text-gray-400 py-8 text-center">Belum ada firmware yang dipublikasikan.</p>
        ) : (
          <div className="divide-y divide-gray-700">
            {updates.map((item) => (
              <article key={item.version} className="py-4 flex flex-col md:flex-row md:items-center gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-semibold text-primary">v{item.version}</span>
                    <span className="text-xs text-gray-500 font-mono truncate">{item.md5}</span>
                  </div>
                  <p className="text-sm text-gray-300 mt-2 whitespace-pre-wrap">{item.notes}</p>
                </div>
                <div className="flex gap-2">
                  <a className="btn-outline p-2" title="Download" href={item.url} target="_blank" rel="noreferrer"><Download size={17} /></a>
                  <button className="btn-outline p-2" title="Edit" onClick={() => handleEdit(item)}><Pencil size={17} /></button>
                  <button className="btn-danger p-2" title="Hapus" disabled={saving} onClick={() => handleDelete(item)}><Trash2 size={17} /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Message({ type, children }) {
  const success = type === 'success';
  const error = type === 'error';
  return (
    <div className={`p-4 border rounded-lg flex gap-3 ${success ? 'bg-green-500/10 border-green-500/30' : error ? 'bg-red-500/10 border-red-500/30' : 'bg-primary/10 border-primary/30'}`}>
      {success ? <CheckCircle2 className="text-green-400 shrink-0" size={20} /> : <AlertCircle className={error ? 'text-red-400 shrink-0' : 'text-primary shrink-0'} size={20} />}
      <p className="text-sm">{children}</p>
    </div>
  );
}
