import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowsClockwise,
  ChartLineUp,
  CheckCircle,
  Database,
  DownloadSimple,
  FloppyDisk,
  Flask,
  GearSix,
  Leaf,
  PencilSimple,
  Plus,
  SpinnerGap,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { insforge, FEATURE_LABELS, MODEL_LABELS, type CalibrationV2, type Mangga, type Sample } from './lib/insforge'
import { SpectrumOverviewChart } from './components/SpectrumOverviewChart'
import { StatsOverview } from './components/StatsOverview'
import './App.css'

function formatWaktu(iso: string | undefined | null) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatAngka(v: number | null | undefined, digits = 0) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '-'
  return Number(v).toFixed(digits)
}

// Only show mangga with id >= 49 (new CSV data)
const MIN_MANGGA_ID = 49

function naturalSortDesc(a: Mangga, b: Mangga) {
  return b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' })
}

// ---------- App ----------
function App() {
  return (
    <Routes>
      <Route path="/" element={<UkurPage />} />
      <Route path="/mangga" element={<ManggaList />} />
      <Route path="/mangga/:id" element={<ManggaDetail />} />
      <Route path="*" element={<UkurPage />} />
    </Routes>
  )
}

// ---------- Brand ----------
function Brand() {
  return (
    <div className="brand-row">
      <div className="brand-mark"><Leaf size={20} weight="fill" /></div>
      <div className="brand-text">
        <h1>NutriSense</h1>
        <p className="sub">Kalibrasi & monitoring vitamin C</p>
      </div>
    </div>
  )
}

// ---------- Topbar (dengan nav) ----------
function Topbar() {
  return (
    <header className="topbar">
      <Brand />
      <nav className="nav">
        <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Database size={16} /> Data
        </NavLink>
        <NavLink to="/mangga" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Leaf size={16} /> Kalibrasi
        </NavLink>
      </nav>
    </header>
  )
}

// Overview removed: app now focuses on mango calibration flow only.

// ---------- Ukur (/ukur) ----------

function NirsChart({ sample }: { sample: Sample }) {
  const bars = [
    { label: 'R', value: sample.nir_r },
    { label: 'S', value: sample.nir_s },
    { label: 'T', value: sample.nir_t },
    { label: 'U', value: sample.nir_u },
    { label: 'V', value: sample.nir_v },
    { label: 'W', value: sample.nir_w },
  ]
  const values = bars.map((b) => Number(b.value) || 0)
  const dataMax = Math.max(...values, 1)
  const niceMax = Math.ceil(dataMax / 500) * 500 || 500
  const ticks = [0, Math.round(niceMax * 0.25), Math.round(niceMax * 0.5), Math.round(niceMax * 0.75), niceMax]
  return (
    <div className="chart-panel">
      <h3 className="chart-title">Kanal NIR AS7263</h3>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 220 }}>
        {/* Y-axis labels */}
        <div style={{ display: 'flex', flexDirection: 'column-reverse', justifyContent: 'space-between', height: 190, fontSize: 9, color: 'var(--muted)', fontFamily: 'var(--font-mono)', textAlign: 'right', paddingRight: 4, minWidth: 32 }}>
          {ticks.map((t) => <span key={t}>{t}</span>)}
        </div>
        {/* Bars */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', flex: 1 }}>
          {bars.map((b) => {
            const h = Math.max(4, Math.round(((Number(b.value) || 0) / niceMax) * 190))
            return (
              <div key={b.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, gap: 2 }}>
                <div className="mono" style={{ fontSize: 10 }}>{formatAngka(b.value)}</div>
                <div style={{ width: '100%', height: h, background: 'var(--accent)', borderRadius: 3, minHeight: 4 }} />
                <div style={{ fontSize: 10, color: 'var(--muted)' }}>{b.label}</div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function EnvPanel({ sample }: { sample: Sample }) {
  return (
    <div className="chart-panel">
      <h3 className="chart-title">Suhu & Kelembapan</h3>
      <div className="env-grid">
        <div className="env-cell">
          <div className="label">Suhu</div>
          <div className="value mono">{formatAngka(sample.temperature, 1)} °C</div>
        </div>
        <div className="env-cell">
          <div className="label">Kelembapan</div>
          <div className="value mono">{formatAngka(sample.humidity, 0)} %</div>
        </div>
        <div className="env-cell">
          <div className="label">Warna (R/G/B/C)</div>
          <div className="value mono small">
            {formatAngka(sample.color_r)} / {formatAngka(sample.color_g)} / {formatAngka(sample.color_b)} / {formatAngka(sample.color_c)}
          </div>
        </div>
      </div>
    </div>
  )
}

function UkurPage() {
  const [err, setErr] = useState('')

  // Data dari nutrisense_measurements
  const [rows, setRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editBusy, setEditBusy] = useState(false)
  const [selectedRow, setSelectedRow] = useState<any | null>(null)
  const [editingLabId, setEditingLabId] = useState<number | null>(null)
  const [labValue, setLabValue] = useState('')
  const [labBusy, setLabBusy] = useState(false)

  const loadData = useCallback(async () => {
    const { data: sData, error: sErr } = await insforge.database
      .from('nutrisense_measurements')
      .select('*')
      .order('created_at', { ascending: false })
    if (!sErr) setRows((sData ?? []) as any[])
    setLoading(false)
  }, [])

  useEffect(() => { void loadData() }, [loadData])

  async function saveRename(id: number) {
    if (!editName.trim()) { setErr('Nama tidak boleh kosong'); return }
    setErr(''); setEditBusy(true)
    try {
      const { error } = await insforge.database
        .from('nutrisense_measurements')
        .update({ mangga_name: editName.trim() })
        .eq('id', id)
      if (error) throw error
      setEditingId(null)
      void loadData()
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal rename')
    } finally {
      setEditBusy(false)
    }
  }

  async function saveLab(id: number) {
    const val = parseFloat(labValue)
    if (isNaN(val)) { setErr('Masukkan angka yang valid'); return }
    setErr(''); setLabBusy(true)
    try {
      const { error } = await insforge.database
        .from('nutrisense_measurements')
        .update({ vitc_lab: val })
        .eq('id', id)
      if (error) throw error
      setEditingLabId(null)
      void loadData()
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal simpan lab')
    } finally {
      setLabBusy(false)
    }
  }

  async function deleteRow(id: number) {
    if (!confirm('Hapus data ini?')) return
    try {
      const { error } = await insforge.database
        .from('nutrisense_measurements')
        .delete()
        .eq('id', id)
      if (error) throw error
      if (selectedRow?.id === id) setSelectedRow(null)
      void loadData()
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal hapus')
    }
  }

  const validVitC = rows.map((r) => Number(r.vitc_lab || r.vitc_pred)).filter((v) => !isNaN(v) && v > 0)
  const avgVitC = validVitC.length > 0 ? validVitC.reduce((a, b) => a + b, 0) / validVitC.length : 24.6

  const validTemp = rows.map((r) => Number(r.temperature)).filter((v) => !isNaN(v) && v > 0)
  const avgTemp = validTemp.length > 0 ? validTemp.reduce((a, b) => a + b, 0) / validTemp.length : 27.5

  const validHum = rows.map((r) => Number(r.humidity)).filter((v) => !isNaN(v) && v > 0)
  const avgHum = validHum.length > 0 ? validHum.reduce((a, b) => a + b, 0) / validHum.length : 67

  return (
    <div className="shell">
      <Topbar />

      <section className="hasil-hero" style={{ marginBottom: 20 }}>
        <div>
          <h2>Hasil Pengukuran & Analisis NIR</h2>
          <p className="muted small">Spektroskopi Near Infrared (AS7263 610–860nm), Warna Kulit TCS34725, dan Estimasi Vitamin C Mangga.</p>
        </div>
      </section>

      {/* Ringkasan Statistik */}
      <StatsOverview
        totalCount={rows.length}
        avgVitC={avgVitC}
        avgTemp={avgTemp}
        avgHum={avgHum}
        mape={14.72}
      />

      {/* Kurva Spektrum NIR (AS7263: 610 nm – 860 nm) */}
      <SpectrumOverviewChart
        rows={rows}
        selectedId={selectedRow?.id}
        onSelectRow={(id) => {
          const target = rows.find((r) => r.id === id)
          if (target) setSelectedRow(target)
        }}
      />

      {err && <div className="feedback err"><WarningCircle size={14} weight="bold" /> {err}</div>}

      {/* Chart saat select data */}
      {selectedRow && (
        <section className="result-wrap" style={{ marginTop: 24 }} aria-label="Detail data terpilih">
          <div className="result-head">
            <h2>{selectedRow.mangga_name}</h2>
            <span className="muted small">#{selectedRow.id} · {formatWaktu(selectedRow.created_at)}</span>
          </div>
          <div className="result-prediction">
            {selectedRow.vitc_pred ? (
              <>
                <div className="label">Prediksi Vitamin C</div>
                <div className="value mono">{Number(selectedRow.vitc_pred).toFixed(2)} mg/100g</div>
              </>
            ) : (
              <>
                <div className="label">Prediksi Vitamin C</div>
                <div className="value warn">Di luar range kalibrasi</div>
              </>
            )}
            {selectedRow.vitc_lab && (
              <>
                <div className="label" style={{ marginTop: 8 }}>Lab Titrasi</div>
                <div className="value mono">{Number(selectedRow.vitc_lab).toFixed(2)} mg/100g</div>
              </>
            )}
          </div>
          <div className="charts-grid">
            <NirsChart sample={{
              id: selectedRow.id, mangga_id: null, created_at: '',
              nir_r: selectedRow.nir_r, nir_s: selectedRow.nir_s, nir_t: selectedRow.nir_t,
              nir_u: selectedRow.nir_u, nir_v: selectedRow.nir_v, nir_w: selectedRow.nir_w,
              color_r: selectedRow.color_r ?? 0, color_g: selectedRow.color_g ?? 0,
              color_b: selectedRow.color_b ?? 0, color_c: selectedRow.color_c ?? 0,
              temperature: selectedRow.temperature, humidity: selectedRow.humidity,
            }} />
            <EnvPanel sample={{
              id: selectedRow.id, mangga_id: null, created_at: '',
              nir_r: 0, nir_s: 0, nir_t: 0, nir_u: 0, nir_v: 0, nir_w: 0,
              color_r: selectedRow.color_r ?? 0, color_g: selectedRow.color_g ?? 0,
              color_b: selectedRow.color_b ?? 0, color_c: selectedRow.color_c ?? 0,
              temperature: selectedRow.temperature, humidity: selectedRow.humidity,
            }} />
          </div>
        </section>
      )}

      {/* Tabel semua data */}
      <section className="table-card" style={{ marginTop: 24 }} aria-label="Semua data pengukuran">
        <div className="table-head">
          <h2>Data Pengukuran</h2>
          <button className="btn-ghost" onClick={() => void loadData()}>
            <ArrowsClockwise size={16} className={loading ? 'spin' : ''} /> Muat Ulang
          </button>
        </div>

        {loading ? (
          <div className="skeleton-wrap">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton-row" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <Database size={32} weight="duotone" />
            <p><strong>Belum ada data pengukuran.</strong></p>
            <p className="muted small">Tekan tombol "Ukur" di atas untuk mulai mengukur.</p>
          </div>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 36 }}>ID</th>
                  <th style={{ width: 80 }}>Jam</th>
                  <th>Nama</th>
                  <th className="mono">R</th>
                  <th className="mono">S</th>
                  <th className="mono">T</th>
                  <th className="mono">U</th>
                  <th className="mono">V</th>
                  <th className="mono">W</th>
                  <th className="mono">R</th>
                  <th className="mono">G</th>
                  <th className="mono">B</th>
                  <th className="mono">C</th>
                  <th className="mono" style={{ width: 44 }}>T°</th>
                  <th className="mono" style={{ width: 44 }}>RH</th>
                  <th>Pred</th>
                  <th>Lab</th>
                  <th style={{ width: 28 }}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const isEditing = editingId === s.id
                  const isEditingLab = editingLabId === s.id
                  const isSelected = selectedRow?.id === s.id
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedRow(isSelected ? null : s)}
                      style={{ cursor: 'pointer', background: isSelected ? 'var(--accent-muted)' : undefined }}
                    >
                      <td className="mono">{s.id}</td>
                      <td className="mono small" style={{ whiteSpace: 'nowrap' }}>{formatWaktu(s.created_at)}</td>
                      <td>
                        {isEditing ? (
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <input
                              className="text-input"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') void saveRename(s.id); if (e.key === 'Escape') setEditingId(null) }}
                              autoFocus
                              style={{ width: 100, padding: '2px 4px', fontSize: 11 }}
                            />
                            <button className="icon-btn" onClick={() => void saveRename(s.id)} disabled={editBusy}>
                              {editBusy ? <SpinnerGap size={10} className="spin" /> : <FloppyDisk size={10} />}
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <span style={{ fontSize: 12 }}>{s.mangga_name}</span>
                            <button className="icon-btn" onClick={(e) => { e.stopPropagation(); setEditingId(s.id); setEditName(s.mangga_name) }} title="Rename">
                              <PencilSimple size={10} />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="mono small">{formatAngka(s.nir_r)}</td>
                      <td className="mono small">{formatAngka(s.nir_s)}</td>
                      <td className="mono small">{formatAngka(s.nir_t)}</td>
                      <td className="mono small">{formatAngka(s.nir_u)}</td>
                      <td className="mono small">{formatAngka(s.nir_v)}</td>
                      <td className="mono small">{formatAngka(s.nir_w)}</td>
                      <td className="mono small">{formatAngka(s.color_r)}</td>
                      <td className="mono small">{formatAngka(s.color_g)}</td>
                      <td className="mono small">{formatAngka(s.color_b)}</td>
                      <td className="mono small">{formatAngka(s.color_c)}</td>
                      <td className="mono small">{formatAngka(s.temperature, 1)}</td>
                      <td className="mono small">{formatAngka(s.humidity, 0)}</td>
                      <td className="mono">
                        {s.vitc_pred ? (
                          <span className="chip chip-info">{formatAngka(s.vitc_pred, 2)}</span>
                        ) : (
                          <span className="muted small">-</span>
                        )}
                      </td>
                      <td>
                        {isEditingLab ? (
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <input
                              className="text-input"
                              type="number"
                              step="0.01"
                              value={labValue}
                              onChange={(e) => setLabValue(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') void saveLab(s.id); if (e.key === 'Escape') setEditingLabId(null) }}
                              autoFocus
                              onClick={(e) => e.stopPropagation()}
                              style={{ width: 70, padding: '2px 4px', fontSize: 11 }}
                            />
                            <button className="icon-btn" onClick={(e) => { e.stopPropagation(); void saveLab(s.id) }} disabled={labBusy}>
                              {labBusy ? <SpinnerGap size={10} className="spin" /> : <FloppyDisk size={10} />}
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <span className="mono small">{s.vitc_lab ? formatAngka(s.vitc_lab, 2) : '-'}</span>
                            <button className="icon-btn" onClick={(e) => { e.stopPropagation(); setEditingLabId(s.id); setLabValue(s.vitc_lab?.toString() ?? '') }} title="Isi lab">
                              <PencilSimple size={10} />
                            </button>
                          </div>
                        )}
                      </td>
                      <td>
                        <button className="icon-btn danger" style={{ marginLeft: -4 }} onClick={(e) => { e.stopPropagation(); void deleteRow(s.id) }} title="Hapus">
                          <Trash size={12} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

// ---------- Daftar Mangga (/mangga) ----------
function ManggaList() {
  const [list, setList] = useState<Mangga[]>([])
  const [allSamples, setAllSamples] = useState<Sample[]>([])
  const [counts, setCounts] = useState<Record<number, { total: number }>>({})
  const [calibs, setCalibs] = useState<Record<number, CalibrationV2 | null>>({})
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editBusy, setEditBusy] = useState(false)

  const loadData = useCallback(async () => {
    setErr('')
    const { data, error } = await insforge.database
      .from('mangga')
      .select('*')
      .gte('id', MIN_MANGGA_ID)
      .order('id', { ascending: true })
    if (error) { setErr(error.message); setLoading(false); return }
    setList(((data ?? []) as Mangga[]).sort(naturalSortDesc))

    const { data: sData, error: sErr } = await insforge.database
      .from('samples')
      .select('*')
      .gte('mangga_id', MIN_MANGGA_ID)
      .not('mangga_id', 'is', null)
      .order('created_at', { ascending: false })
    if (sErr) { setLoading(false); return }
    setAllSamples((sData ?? []) as Sample[])
    const c: Record<number, { total: number }> = {}
    for (const s of (sData ?? []) as Sample[]) {
      if (!c[s.mangga_id]) c[s.mangga_id] = { total: 0 }
      c[s.mangga_id].total++
    }
    setCounts(c)

    const { data: cData, error: cErr } = await insforge.database
      .from('calibration')
      .select('mangga_id, coefficients, intercept, mape, model_type, model_data')
      .gte('mangga_id', MIN_MANGGA_ID)
      .not('mangga_id', 'is', null)
      .order('id', { ascending: false })
    if (cErr) { setLoading(false); return }
    const map: Record<number, CalibrationV2 | null> = {}
    const seen = new Set<number>()
    for (const row of (cData ?? []) as any[]) {
      if (seen.has(row.mangga_id)) continue
      seen.add(row.mangga_id)
      map[row.mangga_id] = {
        coefficients: row.coefficients,
        intercept: row.intercept,
        mape: row.mape,
        modelType: row.model_type,
        modelData: row.model_data,
      }
    }
    setCalibs(map)
    setLoading(false)
  }, [])

  useEffect(() => { void loadData() }, [loadData])

  async function create() {
    if (!name.trim()) { setErr('Isi nama mangga dulu'); return }
    setErr(''); setMsg(''); setBusy(true)
    try {
      const { error } = await insforge.database
        .from('mangga')
        .insert([{ name: name.trim(), notes: notes.trim() || null }])
      if (error) throw error
      setMsg(`Mangga "${name.trim()}" dibuat. Set mangga aktif di device dengan /mangga <id>.`)
      setName(''); setNotes('')
      void loadData()
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal membuat mangga')
    } finally {
      setBusy(false)
    }
  }

  async function hapus(id: number, nm: string) {
    if (!confirm(`Hapus mangga "${nm}" beserta kalibrasinya? Sampel tetap ada (lepas dari mangga).`)) return
    setErr(''); setMsg('')
    const { error } = await insforge.database.from('mangga').delete().eq('id', id)
    if (error) { setErr(error.message); return }
    setMsg('Mangga dihapus.')
    void loadData()
  }

  async function saveRename(id: number) {
    if (!editName.trim()) { setErr('Nama tidak boleh kosong'); return }
    setErr(''); setMsg(''); setEditBusy(true)
    try {
      const { error } = await insforge.database
        .from('mangga')
        .update({ name: editName.trim() })
        .eq('id', id)
      if (error) throw error
      // Rename juga di nutrisense_measurements kalau ada (ignore error)
      void insforge.functions.invoke('nutrisense-rename', {
        body: { old_name: list.find(m => m.id === id)?.name, new_name: editName.trim() },
      })
      setMsg('Nama mangga diperbarui.')
      setEditingId(null)
      void loadData()
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal rename')
    } finally {
      setEditBusy(false)
    }
  }

  function downloadAllCsv() {
    if (allSamples.length === 0) return
    const header = [
      'mangga_id', 'mangga_name', 'id', 'jam',
      'nir_r', 'nir_s', 'nir_t', 'nir_u', 'nir_v', 'nir_w',
      'color_r', 'color_g', 'color_b', 'color_c',
      'temperature', 'humidity', 'vitc_lab',
    ]

    const rows = allSamples.map((s) => {
      const m = list.find((x) => x.id === s.mangga_id)
      const lab = m?.vitc_lab !== null && m?.vitc_lab !== undefined ? m.vitc_lab.toString() : ''
      return [
        s.mangga_id ?? '',
        m?.name ?? '',
        s.id,
        formatWaktu(s.created_at),
        formatAngka(s.nir_r),
        formatAngka(s.nir_s),
        formatAngka(s.nir_t),
        formatAngka(s.nir_u),
        formatAngka(s.nir_v),
        formatAngka(s.nir_w),
        formatAngka(s.color_r),
        formatAngka(s.color_g),
        formatAngka(s.color_b),
        formatAngka(s.color_c),
        formatAngka(s.temperature, 1),
        formatAngka(s.humidity),
        lab,
      ]
    })

    const escapeCell = (v: string | number) => {
      const s = String(v)
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return '"' + s.replace(/"/g, '""') + '"'
      }
      return s
    }

    const csv = [header, ...rows]
      .map((row) => row.map(escapeCell).join(','))
      .join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'semua-mangga.csv'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="shell">
      <Topbar />

      <section className="create-card" aria-label="Buat mangga baru">
        <h2>Buat Mangga Baru</h2>
        <div className="create-form">
          <label className="field grow">
            <span className="field-label">Nama</span>
            <input
              className="text-input" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="cth: Mangga Harum Manis A" required
            />
          </label>
          <label className="field grow">
            <span className="field-label">Catatan (opsional)</span>
            <input
              className="text-input" value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="asal kebun, varietas, dll."
            />
          </label>
          <button className="btn-primary" onClick={create} disabled={busy}>
            {busy ? <SpinnerGap size={16} className="spin" /> : <Plus size={16} />}
            Buat
          </button>
        </div>
      </section>

      {msg && <div className="feedback ok"><CheckCircle size={14} weight="bold" /> {msg}</div>}
      {err && <div className="feedback err"><WarningCircle size={14} weight="bold" /> {err}</div>}

      <div className="actions">
        <button className="btn-ghost" onClick={downloadAllCsv} disabled={allSamples.length === 0}>
          <DownloadSimple size={16} /> Download Semua CSV
        </button>
      </div>

      {loading ? (
        <div className="skeleton-wrap">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton-row" />)}
        </div>
      ) : list.length === 0 ? (
        <div className="empty-state">
          <Leaf size={32} weight="duotone" />
          <p><strong>Belum ada mangga.</strong></p>
          <p className="muted small">Buat profil mangga di atas, lalu set mangga aktif di device dengan /mangga &lt;id&gt;.</p>
        </div>
      ) : (
        <div className="mangga-grid">
          {list.map((m) => {
            const cal = calibs[m.id] ?? null
            const cnt = counts[m.id] ?? { total: 0 }
            const isEditing = editingId === m.id
            return (
              <div key={m.id} className="mangga-card">
                <div className="mangga-card-head">
                  <div style={{ flex: 1 }}>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          className="text-input"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') void saveRename(m.id); if (e.key === 'Escape') setEditingId(null) }}
                          autoFocus
                        />
                        <button className="btn-primary" onClick={() => void saveRename(m.id)} disabled={editBusy}>
                          {editBusy ? <SpinnerGap size={14} className="spin" /> : <FloppyDisk size={14} />}
                        </button>
                        <button className="btn-ghost" onClick={() => setEditingId(null)}>
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <h3>{m.name}</h3>
                        <button
                          className="icon-btn"
                          onClick={() => { setEditingId(m.id); setEditName(m.name) }}
                          title="Rename mangga"
                        >
                          <PencilSimple size={14} />
                        </button>
                      </div>
                    )}
                    {m.notes && <p className="muted small">{m.notes}</p>}
                  </div>
                  <button className="icon-btn danger" onClick={() => void hapus(m.id, m.name)} title="Hapus mangga">
                    <Trash size={16} />
                  </button>
                </div>
                <div className="mangga-stats">
                  <span className="chip">{cnt.total} sampel</span>
                  <span className={`chip ${m.vitc_lab !== null && m.vitc_lab !== undefined ? 'chip-bpnn' : 'chip-warn'}`}>
                    {m.vitc_lab !== null && m.vitc_lab !== undefined ? `${m.vitc_lab} mg/100g` : 'lab belum diisi'}
                  </span>
                  {cal ? (
                    <>
                      <span className={`chip ${cal.modelType === 'bpnn' ? 'chip-bpnn' : 'chip-linear'}`}>
                        {MODEL_LABELS[cal.modelType] ?? cal.modelType}
                      </span>
                      <span className="chip chip-info">MAPE {cal.mape.toFixed(2)}%</span>
                    </>
                  ) : (
                    <span className="chip chip-warn">belum kalibrasi</span>
                  )}
                </div>
                <Link className="btn-ghost btn-block" to={`/mangga/${m.id}`}>
                  <GearSix size={16} /> Kelola
                </Link>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ---------- Detail Mangga (/mangga/:id) ----------
function ManggaDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const manggaId = Number(id)

  const [mangga, setMangga] = useState<Mangga | null>(null)
  const [samples, setSamples] = useState<Sample[]>([])
  const [calib, setCalib] = useState<CalibrationV2 | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [cmdBusy, setCmdBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [capturing, setCapturing] = useState(false)
  const [captureMsg, setCaptureMsg] = useState('')
  const [showCharts, setShowCharts] = useState(false)
  const samplesRef = useRef(0)

  const loadData = useCallback(async () => {
    setErr('')
    const { data: m, error: mErr } = await insforge.database
      .from('mangga')
      .select('*')
      .eq('id', manggaId)
      .maybeSingle()
    if (mErr) { setErr(mErr.message); setLoading(false); return }
    if (!m) { setErr('Mangga tidak ditemukan'); setLoading(false); return }
    setMangga(m as Mangga)

    const { data: s, error: sErr } = await insforge.database
      .from('samples')
      .select('*')
      .eq('mangga_id', manggaId)
      .order('created_at', { ascending: false })
    if (sErr) { setErr(sErr.message); setLoading(false); return }
    setSamples((s ?? []) as Sample[])

    const { data: c, error: cErr } = await insforge.database
      .from('calibration')
      .select('coefficients, intercept, mape, model_type, model_data')
      .eq('mangga_id', manggaId)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!cErr && c) {
      setCalib({
        coefficients: c.coefficients,
        intercept: c.intercept,
        mape: c.mape,
        modelType: c.model_type,
        modelData: c.model_data,
      })
    } else {
      setCalib(null)
    }
    setLoading(false)
  }, [manggaId])

  useEffect(() => { void loadData() }, [loadData])

  const labeled = mangga?.vitc_lab !== null && mangga?.vitc_lab !== undefined ? 1 : 0
  const target = 1
  const progressPct = Math.min(100, Math.round((labeled / target) * 100))

  useEffect(() => {
    if (!capturing) return
    const t = setInterval(async () => {
      const { data: s } = await insforge.database
        .from('samples')
        .select('id')
        .eq('mangga_id', manggaId)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle()
      const latest = (s as { id: number } | null)?.id ?? 0
      if (latest > samplesRef.current) {
        samplesRef.current = latest
        setCaptureMsg('Data tersimpan. Ganti posisi mangga lalu tekan "Ambil Data" lagi.')
        setCapturing(false)
        void loadData()
      }
    }, 5000)
    return () => clearInterval(t)
  }, [capturing, samples.length, loadData, manggaId])

  async function saveLab() {
    setErr(''); setMsg('')
    const input = document.getElementById('mangga_lab') as HTMLInputElement | null
    const val = parseFloat(input?.value ?? '')
    if (isNaN(val)) { setErr('Isi nilai vitamin C hasil lab dulu'); return }
    const { error } = await insforge.database
      .from('mangga')
      .update({ vitc_lab: val })
      .eq('id', manggaId)
    if (error) { setErr(error.message); return }
    setMsg('Nilai lab tersimpan.')
    void loadData()
  }

  async function deleteSample(sid: number) {
    if (!confirm(`Hapus sampel #${sid}?`)) return
    setErr(''); setMsg('')
    const { error } = await insforge.database.from('samples').delete().eq('id', sid)
    if (error) { setErr(error.message); return }
    void loadData()
  }

  function downloadCsv() {
    if (samples.length === 0) return
    const lab = mangga?.vitc_lab !== null && mangga?.vitc_lab !== undefined
      ? mangga.vitc_lab.toString()
      : ''

    const header = [
      'id', 'jam',
      'nir_r', 'nir_s', 'nir_t', 'nir_u', 'nir_v', 'nir_w',
      'color_r', 'color_g', 'color_b', 'color_c',
      'temperature', 'humidity', 'vitc_lab',
    ]

    const rows = samples.map((s) => [
      s.id,
      formatWaktu(s.created_at),
      formatAngka(s.nir_r),
      formatAngka(s.nir_s),
      formatAngka(s.nir_t),
      formatAngka(s.nir_u),
      formatAngka(s.nir_v),
      formatAngka(s.nir_w),
      formatAngka(s.color_r),
      formatAngka(s.color_g),
      formatAngka(s.color_b),
      formatAngka(s.color_c),
      formatAngka(s.temperature, 1),
      formatAngka(s.humidity),
      lab,
    ])

    const escapeCell = (v: string | number) => {
      const s = String(v)
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return '"' + s.replace(/"/g, '""') + '"'
      }
      return s
    }

    const csv = [header, ...rows]
      .map((row) => row.map(escapeCell).join(','))
      .join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `mangga-${manggaId}-${mangga?.name ?? ''}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  async function ambilData() {
    if (capturing) return
    setErr(''); setMsg(''); setCaptureMsg(''); setCmdBusy(true)
    const before = samples.length
    samplesRef.current = samples[0]?.id ?? 0
    try {
      const { data, error } = await insforge.functions.invoke('nutrisense-command', {
        body: { type: 'queue', manggaId, action: 'ukur', count: 1, step: before + 1, total: before + 1 },
      })
      if (error) throw error
      const r = data as { ok: boolean; id?: number } | null
      if (!r?.ok) throw new Error('Gagal mengirim perintah')
      setCapturing(true)
      setCaptureMsg(`Menunggu device mengukur data ke-${before + 1}…`)
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal mengirim perintah')
    } finally {
      setCmdBusy(false)
    }
  }

  async function hitungKalibrasi() {
    if (labeled < 1) {
      setErr('Isi nilai vitamin C hasil lab untuk mangga ini dulu.')
      return
    }
    if (samples.length < 10) {
      setErr(`Minimal 10 sampel mentah untuk BPNN (sekarang ${samples.length}).`)
      return
    }
    setErr(''); setMsg(''); setBusy(true)
    try {
      const { data, error } = await insforge.functions.invoke('nutrisense-calibrate', {
        body: { manggaId, modelType: 'bpnn' },
      })
      if (error) throw error
      const r = data as { ok: boolean; mape?: number; sampleCount?: number } | null
      if (!r?.ok) throw new Error(r ? 'Kalibrasi gagal' : 'Tidak ada respons')
      setMsg(`Kalibrasi BPNN selesai. MAPE ${r.mape?.toFixed(2)}% dari ${r.sampleCount} sampel. Device akan mengambilnya saat sync.`)
      void loadData()
    } catch (e: any) {
      setErr(e?.message ?? 'Gagal hitung kalibrasi')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="shell">
        <Topbar />
        <div className="skeleton-wrap">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton-row" />)}
        </div>
      </div>
    )
  }

  return (
    <div className="shell">
      <Topbar />

      <button className="btn-ghost back-btn" onClick={() => navigate('/mangga')}>
        <ArrowLeft size={16} /> Kembali
      </button>

      <div className="detail-head">
        <div>
          <h2>{mangga?.name ?? `Mangga #${manggaId}`}</h2>
          {mangga?.notes && <p className="muted small">{mangga.notes}</p>}
        </div>
        <div className="chips">
          <span className="chip chip-info">ID {manggaId}</span>
          {calib && (
            <>
              <span className={`chip ${calib.modelType === 'bpnn' ? 'chip-bpnn' : 'chip-linear'}`}>
                {MODEL_LABELS[calib.modelType] ?? calib.modelType}
              </span>
              <span className="chip">MAPE {calib.mape.toFixed(2)}%</span>
            </>
          )}
        </div>
      </div>

      <section className="cards" aria-label="Ringkasan mangga">
        <div className="stat-card">
          <div className="stat-icon"><Database size={20} weight="duotone" /></div>
          <div>
            <div className="label">Sampel Mangga</div>
            <div className="value mono">{samples.length}</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><GearSix size={20} weight="duotone" /></div>
          <div>
            <div className="label">Sampel Berlabel</div>
            <div className="value mono">{labeled}</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><ChartLineUp size={20} weight="duotone" /></div>
          <div>
            <div className="label">MAPE Training</div>
            <div className="value mono">{calib ? calib.mape.toFixed(2) + '%' : '-'}</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><Flask size={20} weight="duotone" /></div>
          <div>
            <div className="label">Model Aktif</div>
            <div className="value">{calib ? MODEL_LABELS[calib.modelType] ?? calib.modelType : 'Belum'}</div>
          </div>
        </div>
      </section>

      <div className="progress-row">
        <div className="progress-label">
          <span>Nilai lab mangga</span>
          <span className="mono">{labeled} / {target}</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className="actions">
        <button className="btn-primary" onClick={ambilData} disabled={cmdBusy || capturing}>
          {cmdBusy || capturing ? <SpinnerGap size={16} className="spin" /> : <CheckCircle size={16} />}
          Ambil Data
        </button>
        <button className="btn-primary" onClick={hitungKalibrasi} disabled={busy || labeled < 1 || samples.length < 10}>
          {busy ? <SpinnerGap size={16} className="spin" /> : <Flask size={16} />}
          {busy ? 'Menghitung…' : 'Hitung Kalibrasi'}
        </button>
        <button className="btn-ghost" onClick={downloadCsv} disabled={samples.length === 0}>
          <DownloadSimple size={16} /> Download CSV
        </button>
        <button className="btn-ghost" onClick={() => void loadData()}>
          <ArrowsClockwise size={16} className={loading ? 'spin' : ''} /> Muat Ulang
        </button>
      </div>

      {captureMsg && <div className="feedback ok"><CheckCircle size={14} weight="bold" /> {captureMsg}</div>}
      {msg && <div className="feedback ok"><CheckCircle size={14} weight="bold" /> {msg}</div>}
      {err && <div className="feedback err"><WarningCircle size={14} weight="bold" /> {err}</div>}

      {/* Charts toggle */}
      {samples.length > 0 && (
        <div className="actions">
          <button className="btn-ghost" onClick={() => setShowCharts(!showCharts)}>
            <ChartLineUp size={16} /> {showCharts ? 'Sembunyikan Grafik' : 'Tampilkan Grafik'}
          </button>
        </div>
      )}

      {/* Charts for this mangga's samples */}
      {showCharts && samples.length > 0 && (
        <div className="charts-grid">
          <NirsChart sample={samples[0]} />
          <EnvPanel sample={samples[0]} />
        </div>
      )}

      {showCharts && samples.length > 1 && (
        <section className="table-card" aria-label="Grafik rata-rata sampel">
          <div className="table-head">
            <h2>Rata-rata NIR per Sampel</h2>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 140, overflowX: 'auto', padding: '16px' }}>
            {samples.map((s, i) => {
              const avg = (s.nir_r + s.nir_s + s.nir_t + s.nir_u + s.nir_v + s.nir_w) / 6
              const maxAvg = Math.max(...samples.map((x) => (x.nir_r + x.nir_s + x.nir_t + x.nir_u + x.nir_v + x.nir_w) / 6), 1)
              const h = Math.max(4, Math.round((avg / maxAvg) * 100))
              return (
                <div key={s.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, minWidth: 28 }}>
                  <div className="mono small" style={{ fontSize: 9 }}>{Math.round(avg)}</div>
                  <div style={{ width: 20, height: h, background: 'var(--accent)', borderRadius: 3 }} />
                  <div style={{ fontSize: 9 }}>#{i + 1}</div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <div className="create-card" aria-label="Nilai lab mangga">
        <div className="create-form">
          <label className="field grow">
            <span className="field-label">Vitamin C hasil lab (mg/100g)</span>
            <input
              className="text-input" type="number" step="0.1" id="mangga_lab"
              defaultValue={mangga?.vitc_lab ?? ''}
              placeholder="contoh: 42.5"
            />
          </label>
          <button className="btn-primary" onClick={saveLab}>
            <FloppyDisk size={16} /> Simpan Lab
          </button>
        </div>
      </div>

      <section className="table-card" aria-label="Tabel sampel mangga">
        <div className="table-head">
          <h2>Data Sampel — {mangga?.name ?? manggaId}</h2>
          <span className="muted small">{loading ? 'memuat…' : `${samples.length} sampel`}</span>
        </div>

        {samples.length === 0 ? (
          <div className="empty-state">
            <Database size={32} weight="duotone" />
            <p><strong>Belum ada sampel untuk mangga ini.</strong></p>
            <p className="muted small">
              Tekan <strong>Ambil Data</strong> saat mangga sudah diposisikan di sensor. Ganti sisi lalu tekan lagi untuk menambah data.
            </p>
          </div>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Jam</th>
                  {FEATURE_LABELS.map((l) => <th key={l}>{l}</th>)}
                  <th className="th-actions"></th>
                </tr>
              </thead>
              <tbody>
                {samples.map((s) => (
                  <tr key={s.id}>
                    <td className="mono">{s.id}</td>
                    <td className="mono small">{formatWaktu(s.created_at)}</td>
                    <td className="mono">{formatAngka(s.nir_r)}</td>
                    <td className="mono">{formatAngka(s.nir_s)}</td>
                    <td className="mono">{formatAngka(s.nir_t)}</td>
                    <td className="mono">{formatAngka(s.nir_u)}</td>
                    <td className="mono">{formatAngka(s.nir_v)}</td>
                    <td className="mono">{formatAngka(s.nir_w)}</td>
                    <td className="mono">{formatAngka(s.color_r)}</td>
                    <td className="mono">{formatAngka(s.color_g)}</td>
                    <td className="mono">{formatAngka(s.color_b)}</td>
                    <td className="mono">{formatAngka(s.color_c)}</td>
                    <td className="mono">{formatAngka(s.temperature, 1)}</td>
                    <td className="mono">{formatAngka(s.humidity)}</td>
                    <td className="td-actions">
                      <button className="icon-btn danger" onClick={() => void deleteSample(s.id)} title="Hapus sampel">
                        <Trash size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default App
