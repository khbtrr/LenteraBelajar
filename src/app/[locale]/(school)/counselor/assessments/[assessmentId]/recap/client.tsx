'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ArrowLeft,
  Download,
  Search,
  AlertTriangle,
  Eye,
  UserCheck,
  Pencil,
} from 'lucide-react';
import { BkRecordValidity, BkReviewStatus } from '@prisma/client';
import { exportToExcel } from '@/lib/export';
import { linkBkSubmissionToUserSafe } from '@/lib/actions/bk-assessment';

interface RecapProps {
  locale: string;
  assessment: any;
  initialSubmissions: any[];
  schoolStudents: { id: string; name: string; nis: string | null; email: string }[];
}

const reviewStatusLabel: Record<BkReviewStatus, { label: string; className: string }> = {
  SUBMITTED: { label: 'Menunggu Tinjauan', className: 'bg-[#FF8928] text-white' },
  REVIEWED: { label: 'Sudah Ditinjau', className: 'bg-[#002446] text-white' },
  FOLLOWED_UP: { label: 'Ditindaklanjuti', className: 'bg-emerald-600 text-white' },
};

export function BkRecapClient({
  locale,
  assessment,
  initialSubmissions,
  schoolStudents,
}: RecapProps) {
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [search, setSearch] = useState('');
  const [reviewFilter, setReviewFilter] = useState<string>('ALL');
  const [validityFilter, setValidityFilter] = useState<string>('VALID');

  const [linkingSub, setLinkingSub] = useState<any | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  const validSubmissions = useMemo(
    () => submissions.filter((s) => s.validityStatus === 'VALID'),
    [submissions]
  );

  const stats = useMemo(() => {
    const pending = validSubmissions.filter((s) => s.reviewStatus === 'SUBMITTED').length;
    const reviewed = validSubmissions.filter((s) => s.reviewStatus !== 'SUBMITTED').length;
    const dupFlags = validSubmissions.filter((s) => s.isPotentialDuplicate).length;
    return { totalValid: validSubmissions.length, pending, reviewed, dupFlags };
  }, [validSubmissions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return submissions.filter((sub) => {
      if (validityFilter !== 'ALL' && sub.validityStatus !== validityFilter) return false;
      if (reviewFilter !== 'ALL' && sub.reviewStatus !== reviewFilter) return false;
      if (!q) return true;
      return (
        sub.respondentName.toLowerCase().includes(q) ||
        (sub.originSchool ?? '').toLowerCase().includes(q) ||
        (sub.registrationNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [submissions, search, reviewFilter, validityFilter]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return schoolStudents.slice(0, 50);
    return schoolStudents
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.nis ?? '').toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [schoolStudents, studentSearch]);

  function handleExportExcel() {
    const rows = filtered.map((sub, idx) => {
      const scoreMap = new Map<string, any>(sub.aspectScores.map((a: any) => [a.aspectId, a]));
      const row: Record<string, unknown> = {
        'No.': idx + 1,
        'Nama': sub.respondentName,
        'Asal SMP': sub.originSchool ?? '-',
        'No. Pendaftaran': sub.registrationNumber ?? '-',
        'Tanggal Pengisian': new Date(sub.submittedAt).toLocaleDateString('id-ID'),
      };

      for (const asp of assessment.aspects) {
        const sc = scoreMap.get(asp.id);
        const colName = asp.shortName || asp.name;
        row[colName] = sc ? `${sc.score}/${sc.maxScore} (${sc.percentage}%)` : '-';
      }

      row['Total Skor'] = `${sub.totalScore}/${sub.maxTotalScore}`;
      row['Kategori'] = sub.categoryLabel ?? '-';
      row['Status Tinjauan'] = reviewStatusLabel[sub.reviewStatus as BkReviewStatus]?.label ?? sub.reviewStatus;
      row['Tindak Lanjut BK'] = sub.overallFollowUpNote ?? '';
      return row;
    });

    const safeName = `Rekap-BK-${assessment.periodLabel || assessment.slug}`.replace(/[^a-zA-Z0-9-_]/g, '_');
    exportToExcel(rows, `${safeName}.xlsx`, 'Rekapitulasi BK');
  }

  async function handleSaveLink() {
    if (!linkingSub) return;
    setSavingLink(true);
    try {
      const targetUserId = selectedUserId || null;
      const res = await linkBkSubmissionToUserSafe(linkingSub.id, targetUserId);
      if (!res.ok) {
        window.alert(res.error);
        return;
      }
      const matchedUser = targetUserId ? schoolStudents.find((s) => s.id === targetUserId) ?? null : null;
      setSubmissions((prev) =>
        prev.map((s) => (s.id === linkingSub.id ? { ...s, userId: targetUserId, user: matchedUser } : s))
      );
      setLinkingSub(null);
    } finally {
      setSavingLink(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <Link
            href={`/${locale}/counselor/assessments`}
            className="inline-flex items-center text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#002446]"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />
            Kembali ke Daftar Asesmen BK
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold text-[#002446] dark:text-white">
            Rekapitulasi: {assessment.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Setelah hasil individual ditinjau, gunakan informasi ini untuk merencanakan layanan BK.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="min-h-[40px]">
            <Link href={`/${locale}/counselor/assessments/${assessment.id}/edit`}>
              <Pencil className="h-4 w-4 mr-1.5" />
              Edit Instrumen
            </Link>
          </Button>
          <Button
            type="button"
            onClick={handleExportExcel}
            disabled={filtered.length === 0}
            className="min-h-[40px] bg-[#002446] hover:bg-[#053561] text-white"
          >
            <Download className="h-4 w-4 mr-1.5" />
            Ekspor Excel (.xlsx)
          </Button>
        </div>
      </div>

      {/* Ringkasan Angka Nyata */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Tanggapan Valid</p>
            <p className="text-2xl font-bold text-[#002446] dark:text-white mt-1">{stats.totalValid}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Menunggu Tinjauan BK</p>
            <p className="text-2xl font-bold text-[#ea580c] mt-1">{stats.pending}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Sudah Ditinjau</p>
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">{stats.reviewed}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Potensi Duplikat</p>
            <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1">{stats.dupFlags}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama calon siswa, asal SMP, atau nomor pendaftaran..."
            className="pl-9 min-h-[42px]"
          />
        </div>

        <select
          value={reviewFilter}
          onChange={(e) => setReviewFilter(e.target.value)}
          className="min-h-[42px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
        >
          <option value="ALL">Semua Status Tinjauan</option>
          <option value="SUBMITTED">Menunggu Tinjauan</option>
          <option value="REVIEWED">Sudah Ditinjau</option>
          <option value="FOLLOWED_UP">Ditindaklanjuti</option>
        </select>

        <select
          value={validityFilter}
          onChange={(e) => setValidityFilter(e.target.value)}
          className="min-h-[42px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
        >
          <option value="VALID">Data Valid Saja</option>
          <option value="DUPLICATE">Ditandai Duplikat</option>
          <option value="ARCHIVED">Diarsipkan</option>
          <option value="ALL">Semua Data</option>
        </select>
      </div>

      {/* Tabel Rekapitulasi (Tab 4) */}
      <Card className="border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 dark:bg-slate-900">
                <TableHead className="w-12">No.</TableHead>
                <TableHead className="min-w-[180px]">Nama</TableHead>
                <TableHead className="min-w-[140px]">Asal SMP</TableHead>
                {assessment.aspects.map((asp: any) => (
                  <TableHead key={asp.id} className="text-center whitespace-nowrap">
                    {asp.shortName || asp.name}
                  </TableHead>
                ))}
                <TableHead className="text-center whitespace-nowrap">Total & Kategori</TableHead>
                <TableHead className="min-w-[180px]">Tindak Lanjut BK</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={assessment.aspects.length + 6} className="py-10 text-center text-sm text-slate-500">
                    {submissions.length === 0
                      ? 'Belum ada responden yang mengisi asesmen ini. Bagikan tautan publik atau aktifkan status publikasi agar tanggapan mulai masuk.'
                      : 'Tidak ada data yang cocok dengan filter pencarian saat ini.'}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((sub, idx) => {
                  const scoreMap = new Map<string, any>(sub.aspectScores.map((a: any) => [a.aspectId, a]));
                  const rStatus = reviewStatusLabel[sub.reviewStatus as BkReviewStatus];

                  return (
                    <TableRow key={sub.id}>
                      <TableCell className="text-xs text-slate-500">{idx + 1}</TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-medium text-sm text-slate-900 dark:text-white">
                            {sub.respondentName}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {sub.registrationNumber && (
                              <span className="text-xs text-slate-500">No: {sub.registrationNumber}</span>
                            )}
                            {sub.isPotentialDuplicate && sub.validityStatus === 'VALID' && (
                              <Badge variant="outline" className="text-[11px] border-amber-400 text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="h-3 w-3 mr-1" />
                                Cek Duplikat
                              </Badge>
                            )}
                            {sub.validityStatus !== 'VALID' && (
                              <Badge variant="outline" className="text-[11px]">
                                {sub.validityStatus as BkRecordValidity}
                              </Badge>
                            )}
                            {sub.user && (
                              <Badge variant="outline" className="text-[11px] border-emerald-400 text-emerald-700 dark:text-emerald-400">
                                Tertaut: {sub.user.nis || sub.user.name}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-slate-600 dark:text-slate-300">
                        {sub.originSchool || '-'}
                      </TableCell>
                      {assessment.aspects.map((asp: any) => {
                        const sc = scoreMap.get(asp.id);
                        return (
                          <TableCell key={asp.id} className="text-center text-xs whitespace-nowrap">
                            {sc ? (
                              <div>
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {sc.score}/{sc.maxScore}
                                </span>
                                <span className="block text-[11px] text-slate-500">{sc.percentage}%</span>
                              </div>
                            ) : (
                              '-'
                            )}
                          </TableCell>
                        );
                      })}
                      <TableCell className="text-center whitespace-nowrap">
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-[#002446] dark:text-white">
                            {sub.totalScore}/{sub.maxTotalScore}
                          </p>
                          {sub.categoryLabel && (
                            <p className="text-xs text-slate-600 dark:text-slate-300">{sub.categoryLabel}</p>
                          )}
                          <Badge className={`text-[11px] ${rStatus.className}`}>{rStatus.label}</Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 dark:text-slate-300 max-w-[240px]">
                        <p className="line-clamp-3">{sub.overallFollowUpNote || '-'}</p>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button asChild size="sm" className="bg-[#002446] hover:bg-[#053561] text-white">
                            <Link href={`/${locale}/counselor/assessments/${assessment.id}/submissions/${sub.id}`}>
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              Tinjau
                            </Link>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            title="Tautkan ke akun siswa LenteraBelajar"
                            onClick={() => {
                              setLinkingSub(sub);
                              setSelectedUserId(sub.userId ?? '');
                              setStudentSearch(sub.respondentName);
                            }}
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Dialog Tautkan ke Akun Siswa */}
      <Dialog open={Boolean(linkingSub)} onOpenChange={(open) => !open && setLinkingSub(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tautkan Hasil PPDB ke Akun Siswa</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Responden: <strong>{linkingSub?.respondentName}</strong> ({linkingSub?.originSchool || 'Asal SMP tidak diisi'})
            </p>
            <Input
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Cari nama siswa atau NIS..."
            />
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="w-full min-h-[42px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
            >
              <option value="">Tidak ditautkan ke akun siswa</option>
              {filteredStudents.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} {st.nis ? `(NIS: ${st.nis})` : ''} - {st.email}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkingSub(null)}>
              Batal
            </Button>
            <Button
              onClick={handleSaveLink}
              disabled={savingLink}
              className="bg-[#002446] hover:bg-[#053561] text-white"
            >
              {savingLink ? 'Menyimpan...' : 'Simpan Tautan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
