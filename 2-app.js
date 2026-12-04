/* منصة الأستاذ محمد المدخوم — نسخة حقيقية متصلة بـ Supabase */
(function () {
    'use strict';

    const SUPABASE_URL = 'https://svbojpfrxwhzgmfjnftn.supabase.co';
    const SUPABASE_KEY = 'sb_publishable_cyam4LSK8GKUe-fuKlb5rw_KGb0amBF';
    const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    const TEACHER_PHOTO = '11-teacher.jpg';
    const BRAND_LOGO = '7-brand-logo.png';
    const GRADES = ['الأول بكالوريا', 'الثاني بكالوريا', 'الثالث الثانوي'];
    const BRANCHES = ['التمليك', 'ش الجيش'];
    const GRADE_LABELS = { 'الأول بكالوريا': 'الصف الأول بكالوريا', 'الثاني بكالوريا': 'الصف الثاني بكالوريا', 'الثالث الثانوي': 'الصف الثالث الثانوي' };
    function gradeLabel(g) { return GRADE_LABELS[g] || g || ''; }
    function placeLabel(b) {
        if (!b) return '';
        if (b === 'التمليك') return 'مقر التمليك';
        if (b === 'ش الجيش') return 'مقر ش الجيش';
        return b;
    }
    function whereLabel(g, b) { return [gradeLabel(g), placeLabel(b)].filter(Boolean).join(' — '); }
    const DAY_GROUPS = ['السبت والثلاثاء', 'الأحد والأربعاء', 'الإثنين والخميس'];
    const GRADE_KINDS = ['تسميع', 'امتحان'];
    const MSG_KINDS = ['غياب', 'درجة تسميع', 'درجة امتحان', 'عامة'];

    const ABS_TPL = 'السلام عليكم، نحيطكم علمًا بأنه تم تسجيل غياب الطالب {الاسم} عن حصة اليوم الموافق {التاريخ} مع الأستاذ محمد المدخوم، أستاذ اللغة العربية، دون إذن مسبق.\nو لذا وجب التنبيه فى حالة تكرار الغياب الحصة القادمة فلن يُسمح بالدخول مرة أخرى.\nولكم كل التقدير والاحترام.';

    const app = document.getElementById('app');
    const foot = document.getElementById('foot');

    const state = {
        session: null,
        staff: null,
        view: 'home',
        students: [],
        groups: [],
        messages: [],
        staffList: [],
        attendance: [],
        grades: [],
        sessionDate: todayISO(),
        sessionTitle: 'حصة',
        filterBranch: '',
        filterDays: '',
        busy: false,
        flash: null,
    };

    /* ---------------- helpers ---------------- */

    function todayISO() {
        const d = new Date();
        const off = d.getTimezoneOffset();
        return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
    }

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function fmtDate(iso) {
        if (!iso) return '—';
        const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
        if (isNaN(d)) return esc(iso);
        return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
    }

    function fmtStamp(iso) {
        if (!iso) return '—';
        const d = new Date(iso);
        if (isNaN(d)) return esc(iso);
        return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }) + '، ' + d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
    }

    function staffName(id) {
        if (!id) return '';
        if (state.staff && state.staff.id === id) return '';
        const hit = (state.staffList || []).filter(function (s) { return s.id === id; })[0];
        return hit ? (hit.full_name || 'مشرف') : 'مشرف';
    }

    function absText(student, dateISO) {
        return ABS_TPL
            .split('{الاسم}').join(student ? student.name : '{الاسم}')
            .split('{التاريخ}').join(fmtDate(dateISO || state.sessionDate));
    }

    function fmtTime(t) {
        if (!t) return '—';
        const parts = String(t).split(':');
        let h = parseInt(parts[0], 10);
        const m = parts[1] || '00';
        const suffix = h < 12 ? 'ص' : 'م';
        h = h % 12 || 12;
        return h + ':' + m + ' ' + suffix;
    }

    function money(n) {
        const v = Number(n || 0);
        return v.toLocaleString('ar-EG') + ' جنيه';
    }

    function isOwner() { return state.staff && state.staff.role === 'owner'; }
    function can(flag) {
        if (!state.staff) return false;
        if (isOwner()) return true;
        return !!state.staff['can_' + flag];
    }

    function flash(kind, text) { state.flash = { kind: kind, text: text }; }

    /* ---------------- ألوان الصفحة (محفوظة على الجهاز بس) ---------------- */
    const THEMES = [
        { id: 'default', name: 'أحمر وذهبي', c1: '#c8102e', c2: '#d4af37' },
        { id: 'emerald', name: 'أخضر', c1: '#137a4b', c2: '#c9a227' },
        { id: 'navy', name: 'أزرق', c1: '#1b4f8f', c2: '#7fb3e0' },
        { id: 'violet', name: 'بنفسجي', c1: '#6b3fa0', c2: '#c8a2e8' },
        { id: 'sunset', name: 'برتقالي', c1: '#b5471f', c2: '#e0a03a' },
    ];
    let themeOpen = false;

    function themeSaved() {
        try { return localStorage.getItem('ustaz_theme') || 'default'; } catch (e) { return 'default'; }
    }

    function themeApply(id) {
        const ok = THEMES.some(function (t) { return t.id === id; }) ? id : 'default';
        if (ok === 'default') document.documentElement.removeAttribute('data-theme');
        else document.documentElement.setAttribute('data-theme', ok);
        try { localStorage.setItem('ustaz_theme', ok); } catch (e) { /* المتصفح بيمنع التخزين */ }
        themeOpen = false;
    }

    function themeRowHtml() {
        const cur = themeSaved();
        const sw = THEMES.map(function (t) {
            return '<button class="swatch' + (t.id === cur ? ' is-on' : '') + '" type="button" data-theme-pick="' + t.id + '"' +
                ' aria-label="' + esc(t.name) + '" title="' + esc(t.name) + '">' +
                '<span style="background:' + t.c1 + '"></span><span style="background:' + t.c2 + '"></span></button>';
        }).join('');
        return '<div class="theme-row">' +
            '<button class="theme-btn" type="button" data-theme-btn aria-expanded="' + (themeOpen ? 'true' : 'false') + '">' +
                '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
                    '<circle cx="12" cy="12" r="9" fill="none" stroke="#fdf8ef" stroke-width="1.8"/>' +
                    '<circle cx="9" cy="9" r="1.7" fill="#c8102e"/><circle cx="15" cy="9" r="1.7" fill="#d4af37"/>' +
                    '<circle cx="8.6" cy="14.4" r="1.7" fill="#1c7a4a"/><circle cx="15.4" cy="14.4" r="1.7" fill="#1b4f8f"/>' +
                '</svg>' +
                '<span>لون الصفحة</span>' +
            '</button>' +
            (themeOpen ? '<div class="swatches">' + sw + '</div>' : '') +
        '</div>';
    }

    function drawFlash() {
        if (!state.flash) return '';
        const f = state.flash;
        state.flash = null;
        return '<div class="msg msg--' + (f.kind === 'ok' ? 'ok' : f.kind === 'err' ? 'err' : 'info') + '">' + esc(f.text) + '</div>';
    }

    function errText(error) {
        if (!error) return 'حصل خطأ غير معروف.';
        const m = (error.message || '') + ' ' + (error.error_description || '');
        if (/invalid login credentials/i.test(m)) return 'الإيميل أو الباسورد غلط.';
        if (/email not confirmed/i.test(m)) return 'الإيميل لسه مش متأكد.';
        if (/user already registered/i.test(m)) return 'الإيميل ده متسجل قبل كده. جرّب تدخل بيه.';
        if (/password should be at least/i.test(m)) return 'الباسورد لازم ٦ حروف على الأقل.';
        if (/not_owner/i.test(m)) return 'العملية دي للأستاذ بس.';
        if (/weak_password/i.test(m)) return 'الباسورد الجديد لازم ٨ حروف على الأقل.';
        if (/should be different from the old password/i.test(m)) return 'الباسورد الجديد لازم يكون مختلف عن الباسورد الحالي.';
        if (/row-level security|permission denied|violates row-level/i.test(m)) return 'مالكش صلاحية للعملية دي.';
        if (/duplicate key/i.test(m)) return 'العنصر ده متسجل قبل كده.';
        return (error.message || 'حصل خطأ.') + (error.hint ? ' — ' + error.hint : '');
    }

    /* ---------------- auth ---------------- */

    async function boot() {
        themeApply(themeSaved());
        render();
        let session = null;
        try {
            const res = await Promise.race([
                sb.auth.getSession(),
                new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 3000); }),
            ]);
            session = res && res.data ? res.data.session : null;
        } catch (error) {
            session = null;
        }
        state.session = session || null;
        sb.auth.onAuthStateChange(function (_event, session) {
            state.session = session || null;
            if (!session) { state.staff = null; state.view = 'home'; render(); }
        });
        if (state.session) {
            await loadStaff();
        }
        render();
        paintOfflineBar();
        window.addEventListener('online', function () { syncQueue(true); });
        window.addEventListener('offline', function () { paintOfflineBar(); });
        if (netOnline()) syncQueue(true);
    }

    async function loadStaff() {
        if (!state.session) return;
        let data = null, error = null;
        try {
            const res = await sb.from('staff').select('*').eq('id', state.session.user.id).maybeSingle();
            data = res.data; error = res.error;
        } catch (thrown) {
            error = thrown || { message: 'network' };
        }
        if (error) {
            state.staff = null;
            state.offlineStart = !netOnline();
            if (!state.offlineStart) flash('err', errText(error));
            return;
        }
        state.offlineStart = false;
        state.staff = data || null;
        state.studentData = null;
        if (!(state.staff && state.staff.active)) {
            try {
                const r = await sb.rpc('my_student_data');
                if (!r.error && r.data) state.studentData = r.data;
            } catch (e) { /* مش طالب */ }
        }
    }

    async function signIn(email, password) {
        const { error } = await sb.auth.signInWithPassword({ email: email, password: password });
        if (error) throw error;
        await loadStaff();
    }

    async function signUp(fullName, phone, email, password, kind) {
        const { data, error } = await sb.auth.signUp({
            email: email,
            password: password,
            options: { data: { full_name: fullName, phone: phone, kind: kind || 'staff' } },
        });
        if (error) throw error;
        const needsConfirm = !data.session;
        await sb.auth.signOut();
        state.session = null;
        state.staff = null;
        return needsConfirm;
    }

    async function signOut() {
        await sb.auth.signOut();
        state.session = null;
        state.staff = null;
        state.view = 'home';
        render();
    }

    /* ---------------- data ---------------- */

    async function fetchStudents() {
        const { data, error } = await sb.from('students').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        state.students = data || [];
    }

    async function fetchGroups() {
        const { data, error } = await sb.from('groups_overview').select('*');
        if (error) throw error;
        state.groups = data || [];
    }

    async function fetchMessages() {
        const { data, error } = await sb.from('message_log').select('*').order('sent_at', { ascending: false }).limit(100);
        if (error) throw error;
        state.messages = data || [];
    }

    async function fetchStaffList() {
        const { data, error } = await sb.from('staff').select('*').order('created_at', { ascending: true });
        if (error) throw error;
        state.staffList = data || [];
    }

    async function fetchAttendance() {
        const { data, error } = await sb.from('attendance').select('*').eq('session_date', state.sessionDate);
        if (error) throw error;
        const rows = data || [];
        const queued = readQueue().filter(function (r) { return r.session_date === state.sessionDate; });
        if (queued.length) {
            const skip = {};
            queued.forEach(function (r) { skip[queueKey(r)] = true; });
            const kept = rows.filter(function (r) { return !skip[queueKey(r)]; });
            queued.forEach(function (r) { kept.push(Object.assign({}, r, { pending: true })); });
            state.attendance = kept;
        } else {
            state.attendance = rows;
        }
    }

    async function fetchGrades() {
        const { data, error } = await sb.from('grades').select('*').order('graded_on', { ascending: false }).limit(60);
        if (error) throw error;
        state.grades = data || [];
    }

    /* ---------------- render ---------------- */

    function render() {
        if (!state.session) { renderLogin(); return; }
        if (!state.staff && state.offlineStart) {
            app.innerHTML = drawFlash() + '<div class="empty">محتاج نت مرة واحدة عشان تفتح المنصة.<br>وصّل النت واضغط «حاول تاني».</div>' +
                '<div style="text-align:center;margin-top:10px"><button class="btn" onclick="location.reload()">حاول تاني</button></div>';
            bind();
            return;
        }
        if (state.studentData) { renderStudent(); return; }
        if (isStudentUser()) { renderClaim(); return; }
        if (!state.staff) {
            app.innerHTML = drawFlash() + '<div class="empty">مفيش صف مشرف مرتبط بالحساب ده.<br>كلّم الأستاذ محمد.</div>' +
                '<div style="text-align:center;margin-top:10px"><button class="btn btn--ghost" data-act="logout">خروج</button></div>';
            bind();
            return;
        }
        if (!state.staff.active && !isOwner()) { renderPending(); return; }
        renderShell();
    }


    function isStudentUser() {
        const u = state.session && state.session.user;
        return !!(u && u.user_metadata && u.user_metadata.kind === 'student') && !isOwner();
    }

    function renderClaim() {
        const name = (state.session.user.user_metadata && state.session.user.user_metadata.full_name) || '';
        app.innerHTML = '<div class="login">' + drawFlash() +
            '<h1>أهلًا ' + esc(name) + '</h1>' +
            '<p class="lead">اكتب الكود المطبوع على كارتك (نفس اللي جوه الـQR) عشان نربط حسابك ببياناتك.</p>' +
            '<form id="claimform"><div class="field"><label>كود الكارت</label><input type="text" name="code" dir="ltr" required placeholder="USTAZ|..."></div>' +
            '<button class="btn btn--full" type="submit">ربط الحساب</button></form>' +
            '<div style="text-align:center;margin-top:14px"><button class="linkbtn" data-act="logout">خروج</button></div></div>';
        bind();
        document.getElementById('claimform').addEventListener('submit', async function (ev) {
            ev.preventDefault();
            const code = String(new FormData(ev.target).get('code') || '').trim();
            try {
                const r = await sb.rpc('claim_student', { code: code });
                if (r.error) throw r.error;
                if (!r.data) { flash('err', 'الكود غلط أو الكارت ده مربوط بحساب تاني. اتأكد من الكود أو كلّم الأستاذ.'); renderClaim(); return; }
                await loadStaff();
                render();
            } catch (error) { flash('err', errText(error)); renderClaim(); }
        });
    }

    const SUBJECTS = [
        { name: 'النحو', icon: '<svg viewBox="0 0 24 24"><path d="M4 17c4 2 12 2 16 0"/><path d="M8 13l7-7 3 3-7 7-3.5.5z"/></svg>' }, { name: 'البلاغة', icon: '<svg viewBox="0 0 24 24"><path d="M12 3l2.2 5.3L20 10l-4.6 3.4L17 19l-5-2.8L7 19l1.6-5.6L4 10l5.8-1.7z"/></svg>' }, { name: 'الأدب', icon: '<svg viewBox="0 0 24 24"><path d="M12 6c-2-1.6-4.5-2-8-2v13c3.5 0 6 .4 8 2 2-1.6 4.5-2 8-2V4c-3.5 0-6 .4-8 2z"/><path d="M12 6v13"/></svg>' }, { name: 'النصوص', icon: '<svg viewBox="0 0 24 24"><path d="M7 4h10v16H7z"/><path d="M9.5 8h5M9.5 11.5h5M9.5 15h3"/></svg>' }, { name: 'القراءة', icon: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="13" r="3.5"/><circle cx="17.5" cy="13" r="3.5"/><path d="M10 13h4"/></svg>' }, { name: 'القصة', icon: '<svg viewBox="0 0 24 24"><path d="M4 5h16v10H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>' }, { name: 'التعبير', icon: '<svg viewBox="0 0 24 24"><path d="M5 19c3-1 5-4 5-7"/><path d="M14 4l6 6-8 8H6v-6z"/></svg>' }
    ];

    let contentOpen = null;

    const CONTENT_SECTIONS = [
        { id: 'sharh', title: 'محاضرات الشرح', note: 'شرح المنهج حصة بحصة' },
        { id: 'review', title: 'محاضرات المراجعات', note: 'مراجعات وملخصات قبل الامتحان' },
        { id: 'pdf', title: 'الملازم والملفات PDF', note: 'ملازم وواجبات تقدر تنزّلها' }
    ];

    const ART_SHARH = '<svg viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none"><defs><linearGradient id="ga" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a0812"/><stop offset="1" stop-color="#0d0d0d"/></linearGradient></defs><rect width="120" height="80" fill="url(#ga)"/><path d="M0 64c20-10 40 4 60-4s40-16 60-6v26H0z" fill="#8f0d22" opacity=".55"/><rect x="14" y="12" width="92" height="44" rx="6" fill="#10231b" stroke="#d4af37" stroke-width="1.4"/><path d="M24 26h40M24 34h58M24 42h28" stroke="#fdf8ef" stroke-width="2.2" stroke-linecap="round" opacity=".85"/><circle cx="94" cy="46" r="5.5" fill="#c8102e"/><path d="M90 52l-7 11" stroke="#d4af37" stroke-width="3" stroke-linecap="round"/></svg>';

    const ART_REVIEW = '<svg viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none"><defs><linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a0710"/><stop offset="1" stop-color="#0d0d0d"/></linearGradient></defs><rect width="120" height="80" fill="url(#gb)"/><path d="M0 60c22-12 44 6 64-4s38-14 56-4v28H0z" fill="#c8102e" opacity=".35"/><circle cx="60" cy="34" r="19" fill="none" stroke="#d4af37" stroke-width="2.4"/><path d="M60 22v13l9 6" stroke="#fdf8ef" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M28 68h64" stroke="#d4af37" stroke-width="2.6" stroke-linecap="round" opacity=".8"/><path d="M34 58h18M60 58h26" stroke="#fdf8ef" stroke-width="2" opacity=".45"/></svg>';

    const ART_PDF = '<svg viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none"><defs><linearGradient id="gc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c0a0d"/><stop offset="1" stop-color="#0d0d0d"/></linearGradient></defs><rect width="120" height="80" fill="url(#gc)"/><path d="M0 66c20-8 42 4 62-4s36-12 58-4v22H0z" fill="#8f0d22" opacity=".45"/><rect x="38" y="10" width="44" height="56" rx="5" fill="#fdf8ef" opacity=".93"/><path d="M70 10l12 12H70z" fill="#d4af37"/><rect x="44" y="42" width="32" height="14" rx="4" fill="#c8102e"/><text x="60" y="52" text-anchor="middle" font-size="9" font-family="Arial, sans-serif" font-weight="bold" fill="#fff">PDF</text><path d="M44 30h18M44 36h26" stroke="#5b5045" stroke-width="1.6" stroke-linecap="round" opacity=".55"/></svg>';

    const CONTENT_ART = { sharh: ART_SHARH, review: ART_REVIEW, pdf: ART_PDF };

    function branchesHtml(sec, grade) {
        return '<div class="branches">' +
            '<div class="branches__title">فروع ' + esc(gradeLabel(grade)) + ' — ' + esc(sec.title) + '</div>' +
            '<div class="bgrid">' + SUBJECTS.map(function (b) {
                return '<button class="btile" type="button" data-branch="' + esc(sec.id) + '|' + esc(grade) + '|' + esc(b.name) + '"><span class="btile__img">' + b.icon + '</span>' + esc(b.name) + '</button>';
            }).join('') + '</div>' +
        '</div>';
    }

    function contentTilesHtml() {
        return '<div class="content-tiles">' + CONTENT_SECTIONS.map(function (sec) {
            return '<div class="ctile">' +
                '<div class="ctile__art">' + CONTENT_ART[sec.id] + '</div>' +
                '<h4>' + esc(sec.title) + '</h4>' +
                '<div class="ctile__note">' + esc(sec.note) + '</div>' +
                '<div class="cgrid">' + GRADES.map(function (g) {
                    const key = sec.id + '|' + g;
                    return '<button class="gtile' + (contentOpen === key ? ' is-open' : '') + '" type="button" data-content="' + esc(key) + '">' + esc(gradeLabel(g)) + '</button>';
                }).join('') + '</div>' +
                (function () {
                    const parts = String(contentOpen || '').split('|');
                    if (parts[0] !== sec.id || !parts[1]) return '';
                    return branchesHtml(sec, parts[1]);
                })() +
            '</div>';
        }).join('') + '</div>';
    }

    function contentSectionById(id) {
        return CONTENT_SECTIONS.filter(function (x) { return x.id === id; })[0] || null;
    }

    function viewContent() {
        return '<h2 class="title">المحتوى</h2>' +
            '<div class="msg msg--info">دي معاينة شكل صفحة المحتوى اللي الطالب هيشوفها. لسه مفيش ملفات مرفوعة، وأول ما نرفع المحتوى هيفتح من هنا.</div>' +
            contentTilesHtml();
    }

    function renderStudent() {
        const d = state.studentData || {};
        const st = d.student || {};
        const att = d.attendance || [];
        const grades = d.grades || [];
        const skip = { id: 1, student_id: 1, recorded_by: 1, created_at: 1, recorded_at: 1 };
        const aLabel = { present: 'حاضر', absent: 'غايب' };
        app.innerHTML = '<div class="login" style="max-width:560px">' + drawFlash() +
            '<h1>' + esc(st.name || '') + '</h1>' +
            '<p class="lead">' + esc(whereLabel(st.grade, st.branch)) + '</p>' +
            themeRowHtml() +
            '<h3 class="sub">المحتوى</h3>' +
            contentTilesHtml() +
            '<div class="stats"><div class="stat"><div class="n">' + att.filter(function (a) { return a.status === 'present'; }).length + '</div><div class="l">حضور</div></div>' +
            '<div class="stat"><div class="n">' + att.filter(function (a) { return a.status === 'absent'; }).length + '</div><div class="l">غياب</div></div></div>' +
            '<h3 class="sub">الحضور</h3>' +
            (att.length ? att.map(function (a) {
                return '<div class="card"><b>' + esc(a.session_title || '') + '</b> — ' + esc(fmtDate(a.session_date)) + ' <span class="pill ' + (a.status === 'present' ? 'pill--ok' : 'pill--late') + '">' + esc(aLabel[a.status] || a.status) + '</span></div>';
            }).join('') : '<div class="empty">لسه مفيش حضور متسجل.</div>') +
            '<h3 class="sub">الدرجات</h3>' +
            (grades.length ? grades.map(function (g) {
                const extra = Object.keys(g).filter(function (k) { return !skip[k] && k !== 'kind' && k !== 'label' && g[k] !== null && g[k] !== ''; })
                    .map(function (k) { return esc(String(g[k])); }).join(' · ');
                return '<div class="card"><b>' + esc(g.kind || '') + '</b> ' + esc(g.label || '') + '<div class="meta">' + extra + '</div></div>';
            }).join('') : '<div class="empty">لسه مفيش درجات متسجلة.</div>') +
            '<button class="btn btn--ghost btn--full" data-act="logout" style="margin-top:14px">خروج</button></div>';
        bind();
    }

    function renderPending() {
        app.innerHTML = '<div class="login">' +
            '<h1>حسابك مستني تفعيل</h1>' + themeRowHtml() +
            '<p class="lead">يا ' + esc(state.staff.full_name || '') + '، حسابك اتسجل بنجاح.<br>' +
            'الأستاذ محمد لسه ما فعّلوش. أول ما يفعّلك هتقدر تدخل وتشوف الطلاب والحضور والدرجات.</p>' +
            '<button class="btn btn--ghost btn--full" data-act="logout">خروج</button>' +
            '</div>';
        bind();
    }

    const STUDENT_ENABLED = true;

    function renderLogin(mode) {
        if (mode === 'login' || mode === 'signup') state.loginMode = mode;
        if (mode === 'staff' || mode === 'student') { state.loginRole = mode; state.loginMode = 'login'; }
        if (!state.loginRole) { const q = new URLSearchParams(location.search).get('role'); if (q === 'student' || q === 'staff') state.loginRole = q; }
        const role = state.loginRole || null;
        const isSignup = state.loginMode === 'signup';
        const flashHtml = drawFlash();
        const picker = '<div class="rolepick">' +
            '<button class="rolebtn' + (role === 'student' ? ' is-on' : '') + '" data-act="pick-role" data-role="student" type="button">تسجيل دخول طالب</button>' +
            '<button class="rolebtn' + (role === 'staff' ? ' is-on' : '') + '" data-act="pick-role" data-role="staff" type="button">تسجيل دخول مشرف</button>' +
            '</div>';
        let body = '';
        if (role) {
            const who = role === 'student' ? 'الطالب' : 'المشرف';
            body = '<p class="lead">' + (isSignup
                ? (role === 'student' ? 'سجّل حسابك بإيميلك وباسورد، وبعدها هتكتب كود كارتك.' : 'سجّل بياناتك، والأستاذ محمد هيفعّل حسابك بعد المراجعة.')
                : 'ادخل إيميلك و الباسورد.') + '</p>' +
                '<form id="authform">' +
                (isSignup
                    ? '<div class="field"><label>الاسم بالكامل</label><input type="text" name="full_name" autocomplete="name" required></div>' +
                      '<div class="field"><label>رقم الموبايل</label><input type="tel" name="phone" inputmode="tel" autocomplete="tel" required></div>'
                    : '') +
                '<div class="field"><label>الإيميل</label><input type="email" name="email" autocomplete="username" dir="ltr" required></div>' +
                '<div class="field"><label>الباسورد</label><input type="password" name="password" autocomplete="' + (isSignup ? 'new-password' : 'current-password') + '" dir="ltr" required minlength="6"></div>' +
                '<button class="btn btn--full" type="submit" id="authbtn">' + (isSignup ? 'تسجيل ' + who : 'دخول ' + who) + '</button>' +
                '</form>' +
                '<div style="text-align:center;margin-top:14px">' +
                (isSignup
                    ? '<button class="linkbtn" data-act="login-mode" data-mode="login">عندي حساب بالفعل — دخول</button>'
                    : '<button class="linkbtn" data-act="login-mode" data-mode="signup">' + (role === 'student' ? 'تسجيل طالب جديد' : 'تسجيل مشرف جديد') + '</button>') +
                '</div>';
        } else {
            body = '<p class="lead">اختار نوع الدخول.</p>';
        }
        app.innerHTML = '<div class="login">' + flashHtml +
            '<h1>دخول المنصة</h1>' + themeRowHtml() + picker + body + '</div>';
        bind();
        app.querySelectorAll('[data-act="pick-role"]').forEach(function (btn) {
            btn.addEventListener('click', function () { state.loginRole = btn.getAttribute('data-role'); state.loginMode = 'login'; renderLogin(); });
        });
        const form = document.getElementById('authform');
        if (!form) return;
        form.addEventListener('submit', async function (ev) {
            ev.preventDefault();
            if (role === 'student' && !STUDENT_ENABLED) {
                flash('info', 'تسجيل الطلاب لسه بيتجهز. هيشتغل قريبًا.');
                renderLogin();
                return;
            }
            const btn = document.getElementById('authbtn');
            const fd = new FormData(form);
            btn.disabled = true;
            btn.textContent = isSignup ? 'بيتسجل…' : 'بيدخل…';
            try {
                if (isSignup) {
                    const needsConfirm = await signUp(
                        String(fd.get('full_name') || '').trim(),
                        String(fd.get('phone') || '').trim(),
                        String(fd.get('email') || '').trim(),
                        String(fd.get('password') || ''),
                        role
                    );
                    state.loginMode = 'login';
                    flash('ok', role === 'student' ? (needsConfirm
                        ? 'تم إنشاء الحساب. افتح رسالة التأكيد في إيميلك، وبعدها ادخل واكتب كود كارتك.'
                        : 'تم إنشاء حسابك. ادخل بإيميلك والباسورد واكتب كود كارتك.') : needsConfirm
                        ? 'تم إنشاء الحساب. افتح رسالة التأكيد في إيميلك، وبعدها استنى الأستاذ يفعّلك.'
                        : 'تم إنشاء حسابك. استنى الأستاذ محمد يفعّلك، وبعدها ادخل عادي.');
                    render();
                    return;
                }
                await signIn(String(fd.get('email') || '').trim(), String(fd.get('password') || ''));
                state.loginMode = 'login';
                state.view = 'home';
                await refreshView();
            } catch (error) {
                flash('err', errText(error));
                render();
            }
        });
    }

    function navItems() {
        const items = [{ id: 'home', label: 'الرئيسية' }, { id: 'content', label: 'المحتوى' }];
        if (can('view') || can('register')) items.push({ id: 'students', label: 'الطلاب' });
        if (can('view') || can('register')) items.push({ id: 'attendance', label: 'الحضور' });
        if (can('view') || can('register')) items.push({ id: 'grades', label: 'الدرجات' });
        if (can('view') || can('register')) items.push({ id: 'fees', label: 'المصروفات' });
        if (can('view') || can('register')) items.push({ id: 'groups', label: 'المجموعات' });
        if (can('view') || can('message')) items.push({ id: 'messages', label: 'الرسائل' });
        if (can('view') || can('register')) items.push({ id: 'cards', label: 'كروت QR' });
        if (can('register')) items.push({ id: 'scan', label: 'مسح الحضور' });
        if (isOwner()) items.push({ id: 'supervisors', label: 'المشرفون' });
        if (isOwner()) items.push({ id: 'account', label: 'تغيير الباسورد' });
        return items;
    }

    function renderShell() {
        const items = navItems();
        if (!items.some(function (i) { return i.id === state.view; })) state.view = 'home';
        const roleLabel = isOwner() ? 'المالك' : 'مشرف';
        app.innerHTML =
            '<div class="topbar">' +
                '<div class="who"><b>' + esc(state.staff.full_name || state.session.user.email) + '</b><br>' + roleLabel + '</div>' +
                '<button class="btn btn--ghost btn--sm" data-act="logout">خروج</button>' +
            '</div>' +
            themeRowHtml() +
            '<div class="nav">' + items.map(function (i) {
                return '<button data-nav="' + i.id + '"' + (state.view === i.id ? ' aria-current="page"' : '') + '>' + i.label + '</button>';
            }).join('') + '</div>' +
            '<div id="view">' + drawFlash() + '<div class="empty">جارٍ التحميل…</div></div>';
        bind();
        var cur = app.querySelector('.nav button[aria-current="page"]');
        if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {} }
        loadView();
    }

    async function loadView() {
        const box = document.getElementById('view');
        if (!box) return;
        try {
            if (state.view === 'home') { await fetchStudents(); await fetchGroups(); }
            if (state.view === 'students' || state.view === 'fees') { await fetchStudents(); }
            if (state.view === 'attendance') { await fetchStudents(); await fetchAttendance(); }
            if (state.view === 'grades') { await fetchStudents(); await fetchGrades(); }
            if (state.view === 'groups') { await fetchGroups(); }
            if (state.view === 'messages') { await fetchStudents(); await fetchMessages(); if (isOwner()) { await fetchStaffList(); } }
            if (state.view === 'cards') { await fetchStudents(); }
            if (state.view === 'scan') { await fetchStudents(); await fetchAttendance(); }
            if (state.view === 'supervisors') { await fetchStaffList(); }
        } catch (error) {
            box.innerHTML = '<div class="msg msg--err">' + esc(errText(error)) + '</div>';
            return;
        }
        const flashHtml = drawFlash();
        const views = {
            home: viewHome, students: viewStudents, attendance: viewAttendance, grades: viewGrades,
            fees: viewFees, groups: viewGroups, messages: viewMessages, supervisors: viewSupervisors,
            cards: viewCards, scan: viewScan, account: viewAccount, content: viewContent,
        };
        if (state.view === 'cards') { setTimeout(paintCards, 30); }
        if (state.view === 'scan') { setTimeout(paintScanSummary, 30); }
        box.innerHTML = flashHtml + views[state.view]();
        bind();
        foot.textContent = 'منصة الأستاذ محمد المدخوم — البيانات محفوظة على السيرفر (Supabase)';
    }

    async function refreshView() { render(); }

    /* ---------------- views ---------------- */

    function viewHome() {
        const total = state.students.length;
        const late = state.students.filter(function (s) { return s.fees_status === 'متأخر'; }).length;
        const lateTotal = state.students.filter(function (s) { return s.fees_status === 'متأخر'; })
            .reduce(function (sum, s) { return sum + Number(s.fees_amount || 0); }, 0);
        return '<h2 class="title">الرئيسية</h2>' +
            '<div class="stats">' +
                '<div class="stat"><div class="n">' + total + '</div><div class="l">طالب مسجل</div></div>' +
                '<div class="stat"><div class="n">' + late + '</div><div class="l">متأخرين في المصروفات</div></div>' +
                '<div class="stat"><div class="n">' + money(lateTotal) + '</div><div class="l">متأخرات</div></div>' +
                '<div class="stat"><div class="n">' + state.groups.length + '</div><div class="l">مجموعة</div></div>' +
            '</div>' +
            (state.groups.length ? '<h3 class="sub">المجموعات</h3><div class="tablewrap"><table><thead><tr>' +
                '<th>المقر</th><th>الأيام</th><th>الميعاد</th><th>طلاب</th><th>متأخرين</th></tr></thead><tbody>' +
                state.groups.map(function (g) {
                    return '<tr><td>' + esc(placeLabel(g.branch)) + '</td><td>' + esc(g.days) + '</td><td>' + fmtTime(g.slot_time) +
                        '</td><td>' + esc(g.students) + '</td><td>' + esc(g.late_fees) + '</td></tr>';
                }).join('') + '</tbody></table></div>'
                : '<div class="empty">لسه مفيش مجموعات — أول ما تضيف طلاب هتظهر هنا.</div>');
    }

    function filteredStudents() {
        return state.students.filter(function (s) {
            if (state.filterBranch && s.branch !== state.filterBranch) return false;
            if (state.filterDays && s.days !== state.filterDays) return false;
            return true;
        });
    }

    function filterBar() {
        return '<div class="row" style="margin-bottom:12px">' +
            '<div class="field"><label>المقر</label><select data-filter="branch">' +
                '<option value="">كل المقرات</option>' + BRANCHES.map(function (b) {
                    return '<option value="' + esc(b) + '"' + (state.filterBranch === b ? ' selected' : '') + '>' + esc(placeLabel(b)) + '</option>';
                }).join('') + '</select></div>' +
            '<div class="field"><label>الأيام</label><select data-filter="days">' +
                '<option value="">كل المواعيد</option>' + DAY_GROUPS.map(function (d) {
                    return '<option value="' + esc(d) + '"' + (state.filterDays === d ? ' selected' : '') + '>' + esc(d) + '</option>';
                }).join('') + '</select></div>' +
            (can('register') ? '<button class="btn" data-act="new-student" style="margin-bottom:1px">+ طالب جديد</button>' : '') +
            '</div>';
    }

    function viewStudents() {
        const list = filteredStudents();
        return '<h2 class="title">الطلاب</h2>' + filterBar() +
            (list.length ? '<div class="tablewrap"><table><thead><tr>' +
                '<th>الاسم</th><th>الصف</th><th>المقر</th><th>الأيام</th><th>الميعاد</th><th>موبايل الطالب</th><th>موبايل ولي الأمر</th><th></th>' +
                '</tr></thead><tbody>' + list.map(function (s) {
                    return '<tr><td><b>' + esc(s.name) + '</b><div class="meta">' + esc(s.address || '') + '</div></td>' +
                        '<td>' + esc(gradeLabel(s.grade)) + '<div class="meta">' + esc(s.track || '') + '</div></td>' +
                        '<td>' + esc(placeLabel(s.branch)) + '</td><td>' + esc(s.days) + '</td><td>' + fmtTime(s.slot_time) + '</td>' +
                        '<td dir="ltr">' + esc(s.student_phone || '—') + '</td><td dir="ltr">' + esc(s.parent_phone || '—') + '</td>' +
                        '<td class="actions">' + (can('register') ? '<button class="btn btn--ghost btn--sm" data-edit="' + esc(s.id) + '">تعديل</button>' : '') +
                        (isOwner() ? ' <button class="btn btn--danger btn--sm" data-del="' + esc(s.id) + '">حذف</button>' : '') + '</td></tr>';
                }).join('') + '</tbody></table></div>'
                : '<div class="empty">مفيش طلاب مطابقين. ' + (can('register') ? 'اضغط «+ طالب جديد».' : '') + '</div>');
    }

    function viewAttendance() {
        const list = filteredStudents();
        const mark = {};
        state.attendance.forEach(function (a) { mark[a.student_id + '|' + a.session_title] = a.status; });
        return '<h2 class="title">الحضور</h2>' +
            '<div class="row" style="margin-bottom:12px">' +
                '<div class="field"><label>التاريخ</label><input type="date" id="att-date" value="' + esc(state.sessionDate) + '"></div>' +
                '<div class="field"><label>اسم الحصة</label><input type="text" id="att-title" value="' + esc(state.sessionTitle) + '" placeholder="مثال: حصة المراجعة"></div>' +
            '</div>' + filterBar() +
            (list.length ? '<div class="tablewrap"><table><thead><tr><th>الطالب</th><th>المقر</th><th>الحالة</th><th>ولي الأمر</th></tr></thead><tbody>' +
                list.map(function (s) {
                    const current = mark[s.student_id + '|' + state.sessionTitle] || '';
                    return '<tr><td><b>' + esc(s.name) + '</b></td><td>' + esc(placeLabel(s.branch)) + '</td>' +
                        '<td><select data-att="' + esc(s.id) + '" style="max-width:170px">' +
                        '<option value="">— لسه —</option>' +
                        '<option value="present"' + (current === 'present' ? ' selected' : '') + '>حاضر</option>' +
                        '<option value="absent"' + (current === 'absent' ? ' selected' : '') + '>غايب</option>' +
                        '</select></td><td dir="ltr">' + esc(s.parent_phone || '—') + '</td></tr>';
                }).join('') + '</tbody></table></div>'
                : '<div class="empty">مفيش طلاب في الفلتر ده.</div>') +
            '<div class="msg msg--info" style="margin-top:12px">كل ما تحدد حضور طالب بيتحفظ على السيرفر فورًا. رسالة الواتساب لولي الأمر بتتسجل في «الرسائل» — الإرسال التلقائي محتاج ربط واتساب رسمي.</div>';
    }

    function viewGrades() {
        const names = {};
        state.students.forEach(function (s) { names[s.id] = s.name; });
        return '<h2 class="title">الدرجات</h2>' +
            (can('register') ? '<div class="card"><h4>إضافة درجة</h4><form id="gradeform" class="row">' +
                '<div class="field"><label>الطالب</label><select name="student_id" required>' + state.students.map(function (s) {
                    return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
                }).join('') + '</select></div>' +
                '<div class="field"><label>النوع</label><select name="kind">' + GRADE_KINDS.map(function (k) {
                    return '<option value="' + esc(k) + '">' + esc(k) + '</option>';
                }).join('') + '</select></div>' +
                '<div class="field"><label>العنوان</label><input type="text" name="label" placeholder="مثال: سورة البقرة ١-٢٠" required></div>' +
                '<div class="field"><label>الدرجة</label><input type="number" name="score" step="0.5" min="0" required></div>' +
                '<div class="field"><label>من</label><input type="number" name="max_score" step="0.5" min="1" value="20" required></div>' +
                '<div class="field"><label>التاريخ</label><input type="date" name="graded_on" value="' + esc(todayISO()) + '"></div>' +
                '<button class="btn" type="submit">حفظ الدرجة</button>' +
                '</form></div>' : '') +
            (state.grades.length ? '<h3 class="sub">آخر الدرجات</h3><div class="tablewrap"><table><thead><tr>' +
                '<th>الطالب</th><th>النوع</th><th>العنوان</th><th>الدرجة</th><th>التاريخ</th></tr></thead><tbody>' +
                state.grades.map(function (g) {
                    return '<tr><td>' + esc(names[g.student_id] || '—') + '</td><td>' + esc(g.kind) + '</td><td>' + esc(g.label) +
                        '</td><td><b>' + esc(g.score) + '</b> / ' + esc(g.max_score) + '</td><td>' + fmtDate(g.graded_on) + '</td></tr>';
                }).join('') + '</tbody></table></div>'
                : '<div class="empty">لسه مفيش درجات مسجلة.</div>');
    }

    function viewFees() {
        const list = filteredStudents();
        const late = list.filter(function (s) { return s.fees_status === 'متأخر'; });
        return '<h2 class="title">المصروفات</h2>' + filterBar() +
            '<div class="stats"><div class="stat"><div class="n">' + list.length + '</div><div class="l">طالب</div></div>' +
            '<div class="stat"><div class="n">' + late.length + '</div><div class="l">متأخر</div></div>' +
            '<div class="stat"><div class="n">' + money(late.reduce(function (a, s) { return a + Number(s.fees_amount || 0); }, 0)) + '</div><div class="l">إجمالي المتأخرات</div></div></div>' +
            (list.length ? '<div class="tablewrap"><table><thead><tr><th>الطالب</th><th>المبلغ</th><th>الحالة</th><th>تاريخ الدفع</th><th></th></tr></thead><tbody>' +
                list.map(function (s) {
                    return '<tr><td><b>' + esc(s.name) + '</b><div class="meta">' + esc(whereLabel(s.grade, s.branch)) + '</div></td>' +
                        '<td>' + money(s.fees_amount) + '</td>' +
                        '<td><span class="pill ' + (s.fees_status === 'مدفوع' ? 'pill--ok' : 'pill--late') + '">' + esc(s.fees_status) + '</span></td>' +
                        '<td>' + fmtDate(s.fees_paid_on) + '</td>' +
                        '<td class="actions">' + (can('register')
                            ? (s.fees_status === 'مدفوع'
                                ? '<button class="btn btn--ghost btn--sm" data-fee="' + esc(s.id) + '" data-status="متأخر">رجّعها متأخر</button>'
                                : '<button class="btn btn--gold btn--sm" data-fee="' + esc(s.id) + '" data-status="مدفوع">تسجيل دفع</button>')
                            : '') + '</td></tr>';
                }).join('') + '</tbody></table></div>'
                : '<div class="empty">مفيش طلاب في الفلتر ده.</div>');
    }

    function viewGroups() {
        return '<h2 class="title">المجموعات</h2>' +
            (state.groups.length ? '<div class="tablewrap"><table><thead><tr>' +
                '<th>المقر</th><th>الأيام</th><th>الميعاد</th><th>عدد الطلاب</th><th>متأخرين</th></tr></thead><tbody>' +
                state.groups.map(function (g) {
                    return '<tr><td><b>' + esc(placeLabel(g.branch)) + '</b></td><td>' + esc(g.days) + '</td><td>' + fmtTime(g.slot_time) +
                        '</td><td>' + esc(g.students) + '</td><td>' + esc(g.late_fees) + '</td></tr>';
                }).join('') + '</tbody></table></div>'
                : '<div class="empty">لسه مفيش مجموعات.</div>');
    }

    function viewMessages() {
        const names = {};
        const phones = {};
        state.students.forEach(function (s) { names[s.id] = s.name; phones[s.id] = s.parent_phone; });
        return '<h2 class="title">الرسائل</h2>' +
            '<div class="msg msg--info">المنصة بتحفظ الرسالة في السجل بس. علشان تبعتها لولي الأمر دوس «إرسال واتساب» جنب الرسالة، فيفتح واتساب والنص جاهز، وإنت اللي تدوس إرسال.</div>' +
            (can('message') ? '<div class="card"><h4>تسجيل رسالة لولي أمر</h4><form id="msgform">' +
                '<div class="row">' +
                '<div class="field"><label>الطالب</label><select name="student_id"><option value="">— بدون طالب —</option>' +
                    state.students.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') +
                    '</select></div>' +
                '<div class="field"><label>النوع</label><select name="kind">' + MSG_KINDS.map(function (k) {
                    return '<option value="' + esc(k) + '">' + esc(k) + '</option>';
                }).join('') + '</select></div></div>' +
                '<div class="field"><label>نص الرسالة</label><textarea name="body" rows="4" required></textarea>' +
                    '<div style="margin-top:6px"><button class="btn btn--ghost btn--sm" type="button" id="fill-abs">استخدم نص رسالة الغياب</button></div></div>' +
                '<button class="btn" type="submit">حفظ في السجل</button>' +
                '</form></div>' : '') +
            (!can('view') ? '<div class="msg msg--info">سجل الرسائل مش متاح لحسابك. الأستاذ محمد هو اللي يفعّل خيار «يشوف» للمشرفين، ولو محتاج تشوف السجل كلّمه.</div>' : state.messages.length ? '<h3 class="sub">آخر الرسائل</h3>' +
                state.messages.map(function (m) {
                    return '<div class="card"><h4>' + esc(names[m.student_id] || 'بدون طالب') + ' — ' + esc(m.kind) + '</h4>' +
                        '<div class="meta">' + esc(m.body) + '<br>' + fmtDate(String(m.sent_at).slice(0, 10)) + '</div>' +
                        (function () {
                            const ph = waPhone(phones[m.student_id]);
                            if (!m.student_id || ph.length < 11) return '<div class="meta" style="margin-top:8px">مفيش رقم ولي أمر للطالب ده، فمفيش إرسال واتساب.</div>';
                            return '<div style="margin-top:10px"><a class="btn btn--sm" style="text-decoration:none" data-wa-send="1" data-msg-id="' + esc(m.id) + '" href="https://wa.me/' + ph + '?text=' + encodeURIComponent(m.body) + '" target="_blank" rel="noopener">إرسال واتساب لولي الأمر</a></div>';
                        })() +
                        (m.wa_opened_at
                            ? '<div class="meta" style="margin-top:8px;color:#d4af37">اتفتح للإرسال: ' + fmtStamp(m.wa_opened_at) + (staffName(m.wa_opened_by) ? ' — بواسطة: ' + esc(staffName(m.wa_opened_by)) : '') + '</div>'
                            : '<div class="meta" style="margin-top:8px">لسه ماتفتحش للإرسال.</div>') +
                        (isOwner() ? '<div style="margin-top:8px"><button class="btn btn--danger btn--sm" data-del-msg="' + esc(m.id) + '">حذف الرسالة</button></div>' : '') +
                        '</div>';
                }).join('')
                : '<div class="empty">لسه مفيش رسائل مسجلة.</div>');
    }

    function viewAccount() {
        const email = state.session && state.session.user ? (state.session.user.email || '') : '';
        return '<h2 class="title">تغيير الباسورد</h2>' +
            '<div class="msg msg--info">الشاشة دي بتغيّر باسورد حسابك إنت. اكتب الباسورد الحالي الأول، وبعدين الجديد مرتين. الباسورد الجديد لازم ٨ حروف على الأقل.</div>' +
            '<div class="card">' +
                '<h4>حسابك</h4>' +
                '<div class="meta" dir="ltr" style="text-align:right;margin-bottom:12px">' + esc(email) + '</div>' +
                '<form id="pwchange" autocomplete="off">' +
                    '<div class="field"><label>الباسورد الحالي</label><input type="password" name="current" dir="ltr" autocomplete="current-password" required></div>' +
                    '<div class="field"><label>الباسورد الجديد</label><input type="password" name="password" dir="ltr" autocomplete="new-password" minlength="8" required></div>' +
                    '<div class="field"><label>تأكيد الباسورد الجديد</label><input type="password" name="confirm" dir="ltr" autocomplete="new-password" minlength="8" required></div>' +
                    '<div class="actions" style="display:flex;gap:8px;margin-top:6px">' +
                        '<button class="btn" type="submit" id="pwsave">حفظ الباسورد الجديد</button>' +
                    '</div>' +
                '</form>' +
            '</div>' +
            '<div class="msg msg--info">لو مش فاكر الباسورد الحالي، كلّم الأستاذ محمد وهو يعملك واحد جديد.</div>';
    }

    function viewSupervisors() {
        return '<h2 class="title">المشرفون</h2>' +
            '<div class="msg msg--info">الباسوردات مشفّرة ومفيش حد يقدر يشوفها — لا إنت ولا أنا. تقدر تغيّر باسورد أي مشرف من هنا.</div>' +
            (state.staffList.length ? state.staffList.map(function (s) {
                const isMe = s.id === state.session.user.id;
                return '<div class="card"><h4>' + esc(s.full_name || 'بدون اسم') + (s.role === 'owner' ? ' <span class="pill pill--warn">مالك</span>' : '') +
                    (s.active ? ' <span class="pill pill--ok">مفعّل</span>' : ' <span class="pill pill--off">موقوف</span>') + '</h4>' +
                    '<div class="meta" dir="ltr" style="text-align:right">' + esc(s.phone || '—') + '</div>' +
                    (isMe ? '' :
                        '<div class="row" style="margin-top:10px">' +
                        '<label class="switch"><input type="checkbox" data-staff-active="' + esc(s.id) + '"' + (s.active ? ' checked' : '') + '> مفعّل</label>' +
                        '<label class="switch"><input type="checkbox" data-staff-flag="view" data-id="' + esc(s.id) + '"' + (s.can_view ? ' checked' : '') + '> يشوف</label>' +
                        '<label class="switch"><input type="checkbox" data-staff-flag="register" data-id="' + esc(s.id) + '"' + (s.can_register ? ' checked' : '') + '> يسجل</label>' +
                        '<label class="switch"><input type="checkbox" data-staff-flag="message" data-id="' + esc(s.id) + '"' + (s.can_message ? ' checked' : '') + '> يبعت رسائل</label>' +
                        '<button class="btn btn--ghost btn--sm" data-passwd="' + esc(s.id) + '" data-name="' + esc(s.full_name || '') + '">تغيير الباسورد</button>' +
                        '</div>') +
                    '</div>';
            }).join('') : '<div class="empty">مفيش مشرفين غيرك.</div>');
    }

    /* ---------------- student modal ---------------- */

    function openStudentModal(student) {
        const s = student || {};
        const wrap = document.createElement('div');
        wrap.className = 'modal-back';
        wrap.innerHTML = '<div class="modal"><h3>' + (student ? 'تعديل بيانات طالب' : 'طالب جديد') + '</h3>' +
            '<form id="sform">' +
            '<div class="field"><label>صورة الطالب (تظهر في نص كارت الـ QR)</label>' +
            '<input type="file" name="photo" accept="image/*" id="photo-input"></div>' +
            (s.photo_url ? '<div class="meta" style="margin-bottom:8px">في صورة محفوظة للطالب دلوقتي — لو اخترت صورة جديدة هتستبدلها.</div>' : '') +
            '<div class="field"><label>الاسم</label><input type="text" name="name" value="' + esc(s.name || '') + '" required></div>' +
            '<div class="field"><label>العنوان</label><input type="text" name="address" value="' + esc(s.address || '') + '"></div>' +
            '<div class="grid2">' +
            '<div class="field"><label>موبايل الطالب</label><input type="tel" name="student_phone" dir="ltr" value="' + esc(s.student_phone || '') + '"></div>' +
            '<div class="field"><label>موبايل ولي الأمر</label><input type="tel" name="parent_phone" dir="ltr" value="' + esc(s.parent_phone || '') + '"></div>' +
            '</div><div class="grid2">' +
            '<div class="field"><label>الصف</label><select name="grade">' + GRADES.map(function (g) {
                return '<option value="' + esc(g) + '"' + (s.grade === g ? ' selected' : '') + '>' + esc(gradeLabel(g)) + '</option>';
            }).join('') + '</select></div>' +
            '<div class="field"><label>الشعبة</label><input type="text" name="track" value="' + esc(s.track || '') + '" placeholder="علمي / أدبي"></div>' +
            '</div><div class="grid2">' +
            '<div class="field"><label>الكلية المرغوبة</label><input type="text" name="college" value="' + esc(s.college || '') + '"></div>' +
            '<div class="field"><label>المقر</label><select name="branch">' + BRANCHES.map(function (b) {
                return '<option value="' + esc(b) + '"' + (s.branch === b ? ' selected' : '') + '>' + esc(placeLabel(b)) + '</option>';
            }).join('') + '</select></div>' +
            '</div><div class="grid2">' +
            '<div class="field"><label>الأيام</label><select name="days">' + DAY_GROUPS.map(function (d) {
                return '<option value="' + esc(d) + '"' + (s.days === d ? ' selected' : '') + '>' + esc(d) + '</option>';
            }).join('') + '</select></div>' +
            '<div class="field"><label>الميعاد</label><input type="time" name="slot_time" value="' + esc((s.slot_time || '').slice(0, 5)) + '"></div>' +
            '</div><div class="grid2">' +
            '<div class="field"><label>المصروفات (جنيه)</label><input type="number" name="fees_amount" step="1" min="0" value="' + esc(s.fees_amount != null ? s.fees_amount : 300) + '"></div>' +
            '<div class="field"><label>حالة المصروفات</label><select name="fees_status">' +
                '<option value="متأخر"' + (s.fees_status !== 'مدفوع' ? ' selected' : '') + '>متأخر</option>' +
                '<option value="مدفوع"' + (s.fees_status === 'مدفوع' ? ' selected' : '') + '>مدفوع</option>' +
            '</select></div>' +
            '</div>' +
            '<div class="actions"><button class="btn" type="submit">حفظ</button><button class="btn btn--ghost" type="button" data-close>إلغاء</button></div>' +
            '</form></div>';
        document.body.appendChild(wrap);
        wrap.addEventListener('click', function (ev) {
            if (ev.target === wrap || ev.target.hasAttribute('data-close')) wrap.remove();
        });
        wrap.querySelector('#sform').addEventListener('submit', async function (ev) {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            const payload = {
                name: String(fd.get('name') || '').trim(),
                address: String(fd.get('address') || '').trim() || null,
                student_phone: String(fd.get('student_phone') || '').trim() || null,
                parent_phone: String(fd.get('parent_phone') || '').trim() || null,
                grade: String(fd.get('grade') || ''),
                track: String(fd.get('track') || '').trim() || null,
                college: String(fd.get('college') || '').trim() || null,
                branch: String(fd.get('branch') || ''),
                days: String(fd.get('days') || ''),
                slot_time: String(fd.get('slot_time') || '') || null,
                fees_amount: Number(fd.get('fees_amount') || 0),
                fees_status: String(fd.get('fees_status') || 'متأخر'),
            };
            try {
                const fileInput = wrap.querySelector('#photo-input');
                const file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
                let savedId = student ? student.id : null;
                if (student) {
                    const { error } = await sb.from('students').update(payload).eq('id', student.id);
                    if (error) throw error;
                } else {
                    payload.created_by = state.session.user.id;
                    const { data, error } = await sb.from('students').insert(payload).select('id').single();
                    if (error) throw error;
                    savedId = data.id;
                }
                if (file && savedId) {
                    const url = await uploadPhoto(file, savedId);
                    const { error: photoError } = await sb.from('students').update({ photo_url: url }).eq('id', savedId);
                    if (photoError) throw photoError;
                }
                flash('ok', student ? 'تم تعديل بيانات الطالب.' : 'تم إضافة الطالب.');
                wrap.remove();
                await fetchStudents();
                await loadView();
            } catch (error) {
                alert(errText(error));
            }
        });
    }

    /* ---------------- password modal ---------------- */

    function openPasswordModal(id, name) {
        const wrap = document.createElement('div');
        wrap.className = 'modal-back';
        wrap.innerHTML = '<div class="modal"><h3>تغيير باسورد: ' + esc(name) + '</h3>' +
            '<form id="pform"><div class="field"><label>الباسورد الجديد</label><input type="text" name="password" dir="ltr" minlength="8" required></div>' +
            '<div class="msg msg--info">اكتب باسورد من ٨ حروف على الأقل، وابعته للمشرف بنفسك — إحنا مش بنشوفه ولا بنخزنه.</div>' +
            '<div class="actions"><button class="btn" type="submit">تغيير</button><button class="btn btn--ghost" type="button" data-close>إلغاء</button></div>' +
            '</form></div>';
        document.body.appendChild(wrap);
        wrap.addEventListener('click', function (ev) {
            if (ev.target === wrap || ev.target.hasAttribute('data-close')) wrap.remove();
        });
        wrap.querySelector('#pform').addEventListener('submit', async function (ev) {
            ev.preventDefault();
            const pw = String(new FormData(ev.target).get('password') || '');
            try {
                const { error } = await sb.rpc('owner_set_staff_password', { target: id, new_password: pw });
                if (error) throw error;
                wrap.remove();
                flash('ok', 'تم تغيير الباسورد. ابعته للمشرف.');
                await loadView();
            } catch (error) {
                alert(errText(error));
            }
        });
    }

    function waPhone(p) {
        let d = String(p || '').replace(/\D/g, '');
        if (d.startsWith('00')) d = d.slice(2);
        if (d.startsWith('0')) d = '20' + d.slice(1);
        else if (/^1\d{9}$/.test(d)) d = '20' + d;
        return d;
    }

    function openAbsenceModal() {
        const rows = state.attendance.filter(function (a) {
            return a.status === 'absent' && a.session_title === state.sessionTitle && a.session_date === state.sessionDate;
        });
        const list = rows.map(function (a) { return state.students.find(function (s) { return s.id === a.student_id; }); }).filter(Boolean);
        const tpl = ABS_TPL.split('{التاريخ}').join(fmtDate(state.sessionDate));
        const wrap = document.createElement('div');
        wrap.className = 'modal-back';
        wrap.innerHTML = '<div class="modal"><h3>رسائل الغائبين النهاردة</h3>' +
            '<div class="field"><label>نص الرسالة ({الاسم} بيتبدل باسم الطالب)</label><textarea id="abs-body" rows="4" style="width:100%">' + esc(tpl) + '</textarea></div>' +
            '<div id="abs-list">' + (list.length ? list.map(function (s) {
                return '<div class="card" data-sid="' + esc(s.id) + '"><b>' + esc(s.name) + '</b>' +
                    '<div class="meta" dir="ltr" style="text-align:right">' + esc(s.parent_phone || 'مفيش رقم ولي أمر') + '</div>' +
                    (s.parent_phone ? '<div class="actions"><button class="btn btn--sm" data-send="' + esc(s.id) + '">ابعت</button> ' +
                    '<button class="btn btn--ghost btn--sm" data-done="' + esc(s.id) + '">تم الإرسال</button></div>' : '') + '</div>';
            }).join('') : '<div class="empty">مفيش غايبين متسجلين للحصة دي.</div>') + '</div>' +
            '<div class="actions"><button class="btn btn--ghost" type="button" data-close>قفل</button></div></div>';
        document.body.appendChild(wrap);
        function bodyFor(s) { return wrap.querySelector('#abs-body').value.split('{الاسم}').join(s.name); }
        wrap.addEventListener('click', async function (ev) {
            const t = ev.target;
            if (t === wrap || t.hasAttribute('data-close')) { wrap.remove(); return; }
            const sendId = t.getAttribute && t.getAttribute('data-send');
            const doneId = t.getAttribute && t.getAttribute('data-done');
            if (sendId) {
                const s = state.students.find(function (x) { return x.id === sendId; });
                window.open('https://wa.me/' + waPhone(s.parent_phone) + '?text=' + encodeURIComponent(bodyFor(s)), '_blank', 'noopener');
            }
            if (doneId) {
                const s = state.students.find(function (x) { return x.id === doneId; });
                const { error } = await sb.from('message_log').insert({ student_id: s.id, kind: 'غياب', body: bodyFor(s), sent_by: state.session.user.id });
                if (error) { alert(errText(error)); return; }
                t.disabled = true; t.textContent = 'اتسجل ✓';
            }
        });
    }

    /* ---------------- events ---------------- */

    function bind() {
        app.querySelectorAll('[data-nav]').forEach(function (btn) {
            btn.addEventListener('click', function () { state.view = btn.getAttribute('data-nav'); renderShell(); });
        });
        const themeBtn = app.querySelector('[data-theme-btn]');
        if (themeBtn && !themeBtn.getAttribute('data-bound')) {
            themeBtn.setAttribute('data-bound', '1');
            themeBtn.addEventListener('click', function () {
                themeOpen = !(themeBtn.getAttribute('aria-expanded') === 'true');
                render();
            });
        }
        app.querySelectorAll('[data-theme-pick]').forEach(function (b) {
            b.addEventListener('click', function () { themeApply(b.getAttribute('data-theme-pick')); render(); });
        });
        const logout = app.querySelector('[data-act="logout"]');
        if (logout) logout.addEventListener('click', signOut);
        const mode = app.querySelector('[data-act="login-mode"]');
        if (mode) mode.addEventListener('click', function () {
            state.loginMode = mode.getAttribute('data-mode');
            renderLogin(state.loginMode);
        });
        const newStudent = app.querySelector('[data-act="new-student"]');
        if (newStudent) newStudent.addEventListener('click', function () { openStudentModal(null); });

        app.querySelectorAll('[data-edit]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const id = btn.getAttribute('data-edit');
                const student = state.students.find(function (s) { return s.id === id; });
                if (student) openStudentModal(student);
            });
        });
        app.querySelectorAll('[data-del]').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                const id = btn.getAttribute('data-del');
                if (!confirm('متأكد إنك عايز تحذف الطالب ده؟')) return;
                const { error } = await sb.from('students').delete().eq('id', id);
                if (error) { alert(errText(error)); return; }
                flash('ok', 'تم حذف الطالب.');
                await fetchStudents();
                await loadView();
            });
        });
        app.querySelectorAll('[data-wa-send]').forEach(function (a) {
            a.addEventListener('click', function () {
                const id = a.getAttribute('data-msg-id');
                if (!id) return;
                sb.rpc('mark_message_opened', { p_id: id }).then(function () {
                    setTimeout(function () { loadView(); }, 1200);
                }, function () {});
            });
        });
        app.querySelectorAll('[data-del-msg]').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                const id = btn.getAttribute('data-del-msg');
                if (!confirm('متأكد إنك عايز تحذف الرسالة دي من السجل؟')) return;
                const { error } = await sb.from('message_log').delete().eq('id', id);
                if (error) { alert(errText(error)); return; }
                flash('ok', 'تم حذف الرسالة من السجل.');
                await fetchMessages();
                await loadView();
            });
        });
        (function () {
            const form = document.getElementById('msgform');
            if (!form) return;
            const st = form.querySelector('[name="student_id"]');
            const kd = form.querySelector('[name="kind"]');
            const bd = form.querySelector('[name="body"]');
            if (!st || !kd || !bd) return;
            bd.setAttribute('data-auto', bd.value.trim() ? '0' : '1');
            bd.addEventListener('input', function () { bd.setAttribute('data-auto', '0'); });
            function fillTpl() {
                if (kd.value !== 'غياب') return;
                const s = state.students.find(function (x) { return x.id === st.value; });
                if (!s) return;
                if (bd.value.trim() && bd.getAttribute('data-auto') !== '1') return;
                bd.value = absText(s, state.sessionDate);
                bd.setAttribute('data-auto', '1');
            }
            st.addEventListener('change', fillTpl);
            kd.addEventListener('change', fillTpl);
            const fillBtn = document.getElementById('fill-abs');
            if (fillBtn) {
                fillBtn.addEventListener('click', function () {
                    const s = state.students.find(function (x) { return x.id === st.value; });
                    if (!s) { alert('اختار الطالب الأول.'); return; }
                    kd.value = 'غياب';
                    bd.value = absText(s, state.sessionDate);
                    bd.setAttribute('data-auto', '1');
                });
            }
        })();
        app.querySelectorAll('[data-content]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const key = String(btn.getAttribute('data-content') || '');
                contentOpen = (contentOpen === key) ? null : key;
                render();
                setTimeout(function () {
                    const box = app.querySelector('.branches');
                    if (box && contentOpen) { try { box.scrollIntoView({ block: 'center' }); } catch (e) {} }
                }, 80);
            });
        });
        app.querySelectorAll('[data-sendcard]').forEach(function (btn) {
            btn.addEventListener('click', function () { shareCard(btn.getAttribute('data-sendcard')); });
        });
        app.querySelectorAll('[data-branch]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const parts = String(btn.getAttribute('data-branch') || '').split('|');
                const sec = contentSectionById(parts[0]);
                if (!sec) return;
                flash('info', sec.title + ' — ' + parts[1] + ' — ' + parts[2] + ': لسه مفيش محتوى مرفوع هنا. الأستاذ محمد هيرفعه قريب.');
                render();
            });
        });
        app.querySelectorAll('[data-filter]').forEach(function (sel) {
            sel.addEventListener('change', function () {
                if (sel.getAttribute('data-filter') === 'branch') state.filterBranch = sel.value;
                else state.filterDays = sel.value;
                loadView();
            });
        });
        const attDate = document.getElementById('att-date');
        if (attDate) attDate.addEventListener('change', async function () {
            state.sessionDate = attDate.value || todayISO();
            await fetchAttendance();
            await loadView();
        });
        const attTitle = document.getElementById('att-title');
        if (attTitle) attTitle.addEventListener('change', async function () {
            state.sessionTitle = attTitle.value.trim() || 'حصة';
            await fetchAttendance();
            await loadView();
        });
        app.querySelectorAll('[data-att]').forEach(function (sel) {
            sel.addEventListener('change', async function () {
                const studentId = sel.getAttribute('data-att');
                const status = sel.value;
                if (!status) return;
                const row = {
                    student_id: studentId,
                    session_title: state.sessionTitle,
                    session_date: state.sessionDate,
                    status: status,
                    recorded_by: state.session.user.id,
                };
                const { error } = await sb.from('attendance')
                    .upsert(row, { onConflict: 'student_id,session_date,session_title' });
                if (error) { alert(errText(error)); return; }
                await fetchAttendance();
                flash('ok', 'تم تسجيل الحضور.');
                await loadView();
            });
        });
        app.querySelectorAll('[data-fee]').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                const id = btn.getAttribute('data-fee');
                const status = btn.getAttribute('data-status');
                const patch = { fees_status: status, fees_paid_on: status === 'مدفوع' ? todayISO() : null };
                const { error } = await sb.from('students').update(patch).eq('id', id);
                if (error) { alert(errText(error)); return; }
                flash('ok', status === 'مدفوع' ? 'تم تسجيل الدفع.' : 'تم تحويل الحالة لمتأخر.');
                await fetchStudents();
                await loadView();
            });
        });
        const gradeForm = document.getElementById('gradeform');
        if (gradeForm) gradeForm.addEventListener('submit', async function (ev) {
            ev.preventDefault();
            const fd = new FormData(gradeForm);
            const payload = {
                student_id: String(fd.get('student_id') || ''),
                kind: String(fd.get('kind') || 'تسميع'),
                label: String(fd.get('label') || '').trim(),
                score: Number(fd.get('score') || 0),
                max_score: Number(fd.get('max_score') || 20),
                graded_on: String(fd.get('graded_on') || todayISO()),
                recorded_by: state.session.user.id,
            };
            const { error } = await sb.from('grades').insert(payload);
            if (error) { alert(errText(error)); return; }
            flash('ok', 'تم حفظ الدرجة.');
            await fetchGrades();
            await loadView();
        });
        const msgForm = document.getElementById('msgform');
        if (msgForm) msgForm.addEventListener('submit', async function (ev) {
            ev.preventDefault();
            const fd = new FormData(msgForm);
            const payload = {
                student_id: String(fd.get('student_id') || '') || null,
                kind: String(fd.get('kind') || 'عامة'),
                body: String(fd.get('body') || '').trim(),
                sent_by: state.session.user.id,
            };
            const { error } = await sb.from('message_log').insert(payload);
            if (error) { alert(errText(error)); return; }
            flash('ok', 'تم حفظ الرسالة في السجل.');
            await fetchMessages();
            await loadView();
        });
        app.querySelectorAll('[data-staff-active]').forEach(function (box) {
            box.addEventListener('change', async function () {
                const id = box.getAttribute('data-staff-active');
                const { error } = await sb.from('staff').update({ active: box.checked }).eq('id', id);
                if (error) { alert(errText(error)); box.checked = !box.checked; return; }
                flash('ok', box.checked ? 'تم تفعيل المشرف.' : 'تم إيقاف المشرف.');
                await fetchStaffList();
                await loadView();
            });
        });
        app.querySelectorAll('[data-staff-flag]').forEach(function (box) {
            box.addEventListener('change', async function () {
                const id = box.getAttribute('data-id');
                const flag = 'can_' + box.getAttribute('data-staff-flag');
                const patch = {};
                patch[flag] = box.checked;
                const { error } = await sb.from('staff').update(patch).eq('id', id);
                if (error) { alert(errText(error)); box.checked = !box.checked; return; }
                await fetchStaffList();
            });
        });
        app.querySelectorAll('[data-passwd]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                openPasswordModal(btn.getAttribute('data-passwd'), btn.getAttribute('data-name'));
            });
        });
        const pwForm = document.getElementById('pwchange');
        if (pwForm) pwForm.addEventListener('submit', async function (ev) {
            ev.preventDefault();
            const fd = new FormData(pwForm);
            const cur = String(fd.get('current') || '');
            const nw = String(fd.get('password') || '');
            const cf = String(fd.get('confirm') || '');
            if (nw.length < 8) { flash('err', 'الباسورد الجديد لازم ٨ حروف على الأقل.'); await loadView(); return; }
            if (nw !== cf) { flash('err', 'تأكيد الباسورد مش مطابق للباسورد الجديد.'); await loadView(); return; }
            if (nw === cur) { flash('err', 'الباسورد الجديد لازم يكون مختلف عن الباسورد الحالي.'); await loadView(); return; }
            const btn = document.getElementById('pwsave');
            if (btn) { btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; }
            try {
                const email = state.session && state.session.user ? (state.session.user.email || '') : '';
                const check = await sb.auth.signInWithPassword({ email: email, password: cur });
                if (check.error) { flash('err', 'الباسورد الحالي غلط. اتأكد منه وجرّب تاني.'); await loadView(); return; }
                const res = await sb.auth.updateUser({ password: nw });
                if (res.error) throw res.error;
                flash('ok', 'تم تغيير الباسورد. استخدم الباسورد الجديد في الدخول من المرة الجاية.');
                pwForm.reset();
            } catch (error) {
                flash('err', errText(error));
            }
            await loadView();
        });
        const printAll = app.querySelector('[data-act="print-all"]');
        if (printAll) printAll.addEventListener('click', function () { printStudents(filteredStudents()); });
        app.querySelectorAll('[data-printone]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const student = state.students.find(function (s) { return s.id === btn.getAttribute('data-printone'); });
                if (student) printStudents([student]);
            });
        });
        const camStart = app.querySelector('[data-act="cam-start"]');
        if (camStart) camStart.addEventListener('click', startCamera);
        const camStop = app.querySelector('[data-act="cam-stop"]');
        if (camStop) camStop.addEventListener('click', stopCamera);
        const scanForm = document.getElementById('scanform');
        if (scanForm) scanForm.addEventListener('submit', async function (ev) {
            ev.preventDefault();
            const fd = new FormData(scanForm);
            try {
                await markStudent(String(fd.get('student_id') || ''), String(fd.get('status') || 'present'));
                scanStatus('ok', 'تم التسجيل.');
                await paintScanSummary();
            } catch (error) { scanStatus('err', errText(error)); }
        });
        const restAbsent = app.querySelector('[data-act="mark-rest-absent"]');
        if (restAbsent) restAbsent.addEventListener('click', markRestAbsent);
        const absMsgs = app.querySelector('[data-act="absence-msgs"]');
        if (absMsgs) absMsgs.addEventListener('click', openAbsenceModal);
        const scanTitle = document.getElementById('scan-title');
        if (scanTitle) scanTitle.addEventListener('change', async function () {
            state.sessionTitle = scanTitle.value.trim() || 'حصة';
            await paintScanSummary();
        });
        const scanDate = document.getElementById('scan-date');
        if (scanDate) scanDate.addEventListener('change', async function () {
            state.sessionDate = scanDate.value || todayISO();
            await paintScanSummary();
        });
    }

    /* ---------------- QR cards ---------------- */

    const CARD_W = 620;
    const CARD_H = 1262;
    const QR_BOX = 620;

    function logoSource() {
        const link = document.querySelector('link[rel="icon"]');
        return link ? link.getAttribute('href') : '';
    }

    function loadImage(src) {
        return new Promise(function (resolve) {
            if (!src) return resolve(null);
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = function () { resolve(img); };
            img.onerror = function () { resolve(null); };
            img.src = src;
        });
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    async function drawCard(canvas, student) {
        const ctx = canvas.getContext('2d');
        const photo = await loadImage(TEACHER_PHOTO);
        const logo = await loadImage(BRAND_LOGO);
        const W = CARD_W;
        const H = CARD_H;
        canvas.width = W;
        canvas.height = H;
        const CREAM = '#fdf8ef';
        const GOLD = '#d4af37';
        const RED = '#c8102e';
        const INK = '#14100c';
        const GREY = '#5b5045';
        ctx.fillStyle = CREAM;
        ctx.fillRect(0, 0, W, H);

        let qr = null;
        try {
            qr = window.qrcode(0, 'H');
            qr.addData('USTAZ|' + student.id);
            qr.make();
        } catch (error) {
            return 'مش قادر أولّد الكود';
        }
        const count = qr.getModuleCount();
        const quiet = 4;
        const qrBox = Math.round(W * 0.725);
        const qrTop = Math.round(H * 0.0674);
        const cell = Math.floor(qrBox / (count + quiet * 2));
        const total = cell * (count + quiet * 2);
        const offX = Math.round((W - total) / 2);
        const offY = qrTop + Math.round((qrBox - total) / 2);
        ctx.fillStyle = '#0d0d0d';
        for (let r = 0; r < count; r++) {
            for (let c = 0; c < count; c++) {
                if (qr.isDark(r, c)) ctx.fillRect(offX + (c + quiet) * cell, offY + (r + quiet) * cell, cell, cell);
            }
        }

        /* صورة الأستاذ في وسط الكود */
        const psize = Math.round(total * 0.24);
        const pcx = W / 2;
        const pcy = offY + total / 2;
        const pad = Math.max(7, Math.round(psize * 0.10));
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pcx, pcy, psize / 2 + pad, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.beginPath();
        ctx.arc(pcx, pcy, psize / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        if (photo) {
            ctx.drawImage(photo, pcx - psize / 2, pcy - psize / 2, psize, psize);
        } else {
            ctx.fillStyle = '#efe3c8';
            ctx.fillRect(pcx - psize / 2, pcy - psize / 2, psize, psize);
        }
        ctx.restore();

        /* الصندوق الذهبي اللي تحت */
        const boxX = Math.round(W * 0.0371);
        const boxW = Math.round(W * 0.925);
        const boxY = Math.round(H * 0.5016);
        const boxH = H - boxY - Math.round(H * 0.0186);
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = Math.max(2, Math.round(W * 0.004));
        roundRect(ctx, boxX, boxY, boxW, boxH, Math.round(W * 0.022));
        ctx.stroke();

        /* صورة الأستاذ في دايرة بحدود ذهبية */
        const r2 = Math.round(W * 0.095);
        const c2y = boxY + Math.round(boxH * 0.085) + r2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, c2y, r2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        if (photo) ctx.drawImage(photo, W / 2 - r2, c2y - r2, r2 * 2, r2 * 2);
        else { ctx.fillStyle = '#efe3c8'; ctx.fillRect(W / 2 - r2, c2y - r2, r2 * 2, r2 * 2); }
        ctx.restore();
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = Math.max(2, Math.round(W * 0.004));
        ctx.beginPath();
        ctx.arc(W / 2, c2y, r2, 0, Math.PI * 2);
        ctx.stroke();

        /* اللوجو */
        const lw = Math.round(W * 0.75);
        const lh = logo ? Math.round(logo.height * (lw / logo.width)) : 0;
        const logoY = c2y + r2 + Math.round(H * 0.012);
        if (logo) ctx.drawImage(logo, Math.round((W - lw) / 2), logoY, lw, lh);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const ySub = logoY + lh + Math.round(H * 0.012);
        ctx.fillStyle = RED;
        ctx.font = 'bold ' + Math.round(W * 0.036) + 'px "Geeza Pro", Tahoma, sans-serif';
        ctx.fillText('أستاذ اللغة العربية للثانوية العامة والبكالوريا', W / 2, ySub);

        /* أيقونات فيسبوك ويوتيوب */
        const ico = Math.round(W * 0.058);
        const gap = Math.round(W * 0.028);
        const yIco = ySub + Math.round(H * 0.028);
        const cx1 = W / 2 - (ico + gap) / 2;
        const cx2 = W / 2 + (ico + gap) / 2;
        const icy = yIco + ico / 2;
        [cx1, cx2].forEach(function (cx) {
            ctx.fillStyle = RED;
            ctx.beginPath();
            ctx.arc(cx, icy, ico / 2, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold ' + Math.round(ico * 0.62) + 'px Georgia, serif';
        ctx.textBaseline = 'middle';
        ctx.fillText('f', cx1, icy + 1);
        ctx.beginPath();
        const tri = ico * 0.26;
        ctx.moveTo(cx2 - tri * 0.55, icy - tri);
        ctx.lineTo(cx2 - tri * 0.55, icy + tri);
        ctx.lineTo(cx2 + tri * 0.85, icy);
        ctx.closePath();
        ctx.fill();

        ctx.textBaseline = 'top';
        const yEn = yIco + ico + Math.round(H * 0.012);
        ctx.fillStyle = RED;
        ctx.font = 'bold ' + Math.round(W * 0.033) + 'px Arial, sans-serif';
        ctx.fillText('Mohamed AL madkhoum', W / 2, yEn);

        const yName = yEn + Math.round(W * 0.033) + Math.round(H * 0.014);
        ctx.fillStyle = INK;
        ctx.font = 'bold ' + Math.round(W * 0.048) + 'px "Geeza Pro", Tahoma, sans-serif';
        ctx.fillText(String(student.name || '').slice(0, 34), W / 2, yName);

        ctx.fillStyle = GREY;
        ctx.font = Math.round(W * 0.036) + 'px "Geeza Pro", Tahoma, sans-serif';
        ctx.fillText(whereLabel(student.grade, student.branch), W / 2, yName + Math.round(W * 0.048) + Math.round(H * 0.012));

        return selfTest(canvas);
    }

    function selfTest(canvas) {
        try {
            const ctx = canvas.getContext('2d');
            const img = ctx.getImageData(0, 0, canvas.width, QR_BOX);
            const code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (code && code.data && code.data.indexOf('USTAZ|') === 0) return '';
            return 'الكود مش مقروء';
        } catch (error) {
            return 'تعذر اختبار الكود';
        }
    }

    async function paintCards() {
        const canvases = Array.prototype.slice.call(document.querySelectorAll('canvas[data-card]'));
        for (const canvas of canvases) {
            const id = canvas.getAttribute('data-card');
            const student = state.students.find(function (s) { return s.id === id; });
            if (!student) continue;
            const problem = await drawCard(canvas, student);
            const status = document.querySelector('[data-cardstatus="' + id + '"]');
            if (status) {
                if (problem) { status.className = 'pill pill--late'; status.textContent = problem; }
                else { status.className = 'pill pill--ok'; status.textContent = 'الكود مقروء ✓'; }
            }
        }
    }

    function cardText(s) {
        return 'كارت حضور الطالب ' + (s.name || '') + '\nمنصة الأستاذ محمد المدخوم — اللغة العربية\nخلي الكارت معاك واعرضه وقت الحضور.';
    }

    function downloadBlob(blob, name) {
        try {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
            return true;
        } catch (e) { return false; }
    }

    async function shareCard(id) {
        const s = state.students.find(function (x) { return x.id === id; });
        if (!s) return;
        const num = waPhone(s.student_phone || s.parent_phone);
        if (!num) {
            flash('err', 'مفيش رقم موبايل مسجل للطالب ده. سجّل رقمه الأول من تاب الطلاب.');
            render();
            return;
        }
        const canvas = document.querySelector('canvas[data-card="' + id + '"]');
        const text = cardText(s);
        const fname = 'kart-' + String(s.name || 'student').replace(/\s+/g, '-') + '.png';
        let blob = null;
        if (canvas) {
            try { blob = await new Promise(function (res) { canvas.toBlob(res, 'image/png'); }); } catch (e) { blob = null; }
        }
        try {
            if (blob && navigator.canShare && window.File) {
                const file = new File([blob], fname, { type: 'image/png' });
                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({ files: [file], text: text });
                    flash('ok', 'اختار واتساب من القائمة، وبعدين اختار الطالب وابعت الكارت.');
                    render();
                    return;
                }
            }
        } catch (e) {
            if (e && e.name === 'AbortError') return;
        }
        /* البديل: ينزّل صورة الكارت ويفتح واتساب على رقم الطالب برسالة جاهزة */
        if (blob) downloadBlob(blob, fname);
        window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
        flash('info', blob
            ? 'نزّلنا صورة الكارت على جهازك وفتحنا واتساب على رقم الطالب — ارفق الصورة من زر المشبك وابعت.'
            : 'فتحنا واتساب على رقم الطالب برسالة جاهزة — ارفق صورة الكارت وابعت.');
        render();
    }

    function viewCards() {
        const list = filteredStudents();
        return '<h2 class="title">كروت QR</h2>' + filterBar() +
            '<div class="row no-print" style="margin-bottom:12px">' +
            '<button class="btn" data-act="print-all">طباعة ورقة فيها كل الطلبة (' + list.length + ')</button>' +
            '</div>' +
            '<div class="msg msg--info no-print">كل كارت فيه QR بمستوى تصحيح أخطاء عالي (H) وفي نصه صورة الطالب واللوجو تحت الكود — والمنصة بتتأكد إن الكود بيتقرأ بعد تركيب الصورة.</div>' +
            (list.length ? '<div class="cardgrid">' + list.map(function (s) {
                return '<div class="carditem">' +
                    '<canvas data-card="' + esc(s.id) + '" width="' + CARD_W + '" height="' + CARD_H + '"></canvas>' +
                    '<div class="row" style="justify-content:space-between;margin-top:6px">' +
                    '<span class="pill pill--off" data-cardstatus="' + esc(s.id) + '">…</span>' +
                    '<span class="row" style="gap:6px">' +
                    '<button class="btn btn--ghost btn--sm no-print" data-sendcard="' + esc(s.id) + '">إرسال واتساب</button>' +
                    '<button class="btn btn--ghost btn--sm no-print" data-printone="' + esc(s.id) + '">طباعة</button>' +
                    '</span>' +
                    '</div></div>';
            }).join('') + '</div>'
                : '<div class="empty">مفيش طلاب في الفلتر ده.</div>');
    }

    async function printStudents(students) {
        if (!students.length) return;
        const area = document.createElement('div');
        area.className = 'print-area';
        document.body.appendChild(area);
        for (const s of students) {
            const canvas = document.createElement('canvas');
            await drawCard(canvas, s);
            const img = document.createElement('img');
            img.src = canvas.toDataURL('image/png');
            const wrap = document.createElement('div');
            wrap.className = 'card-print';
            wrap.appendChild(img);
            area.appendChild(wrap);
        }
        document.body.classList.add('printing');
        window.print();
        setTimeout(function () { document.body.classList.remove('printing'); area.remove(); }, 800);
    }

    /* ---------------- camera scan ---------------- */

    let scanStream = null;
    let scanRAF = null;
    let scanLast = { text: '', at: 0 };

    function scanStatus(kind, text) {
        const el = document.getElementById('scan-status');
        if (!el) return;
        el.className = 'msg msg--' + (kind === 'ok' ? 'ok' : kind === 'err' ? 'err' : 'info');
        el.textContent = text;
    }

    function viewScan() {
        return '<h2 class="title">مسح الحضور بالكاميرا</h2>' +
            '<div class="row" style="margin-bottom:12px">' +
            '<div class="field"><label>اسم الحصة</label><input type="text" id="scan-title" value="' + esc(state.sessionTitle) + '"></div>' +
            '<div class="field"><label>التاريخ</label><input type="date" id="scan-date" value="' + esc(state.sessionDate) + '"></div>' +
            '</div>' +
            '<div class="card no-print">' +
            '<video id="scan-video" playsinline muted></video>' +
            '<div class="row" style="margin-top:10px">' +
            '<button class="btn" data-act="cam-start">افتح الكاميرا</button>' +
            '<button class="btn btn--ghost" data-act="cam-stop">قفل الكاميرا</button>' +
            '</div>' +
            '<div id="scan-status" class="msg msg--info">جاهز للمسح — اضغط «افتح الكاميرا» وقرّب كارت الطالب.</div>' +
            '</div>' +
            '<div class="card"><h4>تسجيل يدوي</h4><form id="scanform" class="row">' +
            '<div class="field"><label>الطالب</label><select name="student_id">' +
            state.students.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="field"><label>الحالة</label><select name="status"><option value="present">حاضر</option><option value="absent">غايب</option></select></div>' +
            '<button class="btn" type="submit">تسجيل</button></form></div>' +
            '<div class="card"><h4>ملخص الحصة</h4><div id="scan-summary"></div>' +
            '<button class="btn btn--ghost btn--sm" data-act="mark-rest-absent" style="margin-top:8px">تسجيل الغياب للباقي</button> ' +
            '<button class="btn btn--sm" data-act="absence-msgs" style="margin-top:8px">رسائل الغائبين النهاردة</button></div>';
    }

    async function paintScanSummary() {
        const box = document.getElementById('scan-summary');
        if (!box) return;
        try { await fetchAttendance(); } catch (error) { box.textContent = errText(error); return; }
        const mine = state.attendance.filter(function (a) { return a.session_title === state.sessionTitle; });
        const present = mine.filter(function (a) { return a.status === 'present'; }).length;
        const absent = mine.filter(function (a) { return a.status === 'absent'; }).length;
        const total = state.students.length;
        box.innerHTML = '<div class="stats" style="margin:0">' +
            '<div class="stat"><div class="n">' + present + '</div><div class="l">حاضر</div></div>' +
            '<div class="stat"><div class="n">' + absent + '</div><div class="l">غايب</div></div>' +
            '<div class="stat"><div class="n">' + Math.max(0, total - present - absent) + '</div><div class="l">لسه متسجلش</div></div>' +
            '</div><div class="meta" style="margin-top:8px">' + esc(state.sessionTitle) + ' — ' + fmtDate(state.sessionDate) + '</div>';
    }

    async function markStudent(studentId, status) {
        const row = {
            student_id: studentId,
            session_title: state.sessionTitle,
            session_date: state.sessionDate,
            status: status,
            recorded_by: state.session.user.id,
        };
        if (!netOnline()) {
            queueRow(row);
            applyLocal(row, true);
            return;
        }
        try {
            const { error } = await sb.from('attendance').upsert(row, { onConflict: 'student_id,session_date,session_title' });
            if (error) throw error;
            applyLocal(row, false);
        } catch (error) {
            const msg = String((error && (error.message || error.hint)) || '');
            if (!netOnline() || /fetch|network|Failed|timeout/i.test(msg)) {
                queueRow(row);
                applyLocal(row, true);
                return;
            }
            throw error;
        }
    }

    async function handleScan(text) {
        const now = Date.now();
        if (text === scanLast.text && now - scanLast.at < 3000) return;
        scanLast = { text: text, at: now };
        const parts = String(text).split('|');
        const id = parts.length > 1 ? parts[1].trim() : String(text).trim();
        const student = state.students.find(function (s) { return s.id === id; });
        if (!student) { scanStatus('err', 'الكود ده مش تابع لطالب في المنصة.'); return; }
        try {
            await markStudent(student.id, 'present');
            scanStatus('ok', 'تم تسجيل حضور: ' + student.name);
            await paintScanSummary();
        } catch (error) {
            scanStatus('err', errText(error));
        }
    }

    async function startCamera() {
        const video = document.getElementById('scan-video');
        if (!video) return;
        try {
            scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        } catch (error) {
            scanStatus('err', 'مش قادر أفتح الكاميرا: ' + (error && error.message ? error.message : '') + ' — استخدم التسجيل اليدوي.');
            return;
        }
        video.srcObject = scanStream;
        video.classList.add('on');
        try { await video.play(); } catch (error) { /* ignore */ }
        scanStatus('info', 'الكاميرا شغالة — قرّب كارت الطالب من الكاميرا.');
        const canvas = document.createElement('canvas');
        const tick = function () {
            if (!scanStream) return;
            if (video.readyState === video.HAVE_ENOUGH_DATA) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                try {
                    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    const code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
                    if (code && code.data) handleScan(code.data);
                } catch (error) { /* keep scanning */ }
            }
            scanRAF = requestAnimationFrame(tick);
        };
        tick();
    }

    function stopCamera() {
        if (scanRAF) { cancelAnimationFrame(scanRAF); scanRAF = null; }
        if (scanStream) {
            scanStream.getTracks().forEach(function (t) { t.stop(); });
            scanStream = null;
        }
        const video = document.getElementById('scan-video');
        if (video) { video.classList.remove('on'); video.srcObject = null; }
        scanStatus('info', 'الكاميرا مقفولة.');
    }

    async function markRestAbsent() {
        const marked = {};
        state.attendance.filter(function (a) { return a.session_title === state.sessionTitle; })
            .forEach(function (a) { marked[a.student_id] = true; });
        const rest = state.students.filter(function (s) { return !marked[s.id]; });
        if (!rest.length) { scanStatus('ok', 'كل الطلبة متسجلين خلاص.'); return; }
        if (!confirm('تسجيل غياب ' + rest.length + ' طالب مش متسجلين؟')) return;
        try {
            for (const s of rest) await markStudent(s.id, 'absent');
            scanStatus('ok', 'تم تسجيل غياب ' + rest.length + ' طالب.');
            await paintScanSummary();
        } catch (error) {
            scanStatus('err', errText(error));
        }
    }

    /* ---------------- وضع الأوفلاين للحضور ---------------- */

    const QUEUE_KEY = 'ustaz_attendance_queue';

    function netOnline() { return navigator.onLine !== false; }

    function readQueue() {
        try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]') || []; } catch (error) { return []; }
    }

    function writeQueue(rows) {
        try { localStorage.setItem(QUEUE_KEY, JSON.stringify(rows)); } catch (error) { /* المخزن ممتلئ */ }
        paintOfflineBar();
    }

    function queueKey(row) { return row.student_id + '|' + row.session_date + '|' + row.session_title; }

    function queueRow(row) {
        const rows = readQueue();
        const k = queueKey(row);
        const idx = rows.findIndex(function (r) { return queueKey(r) === k; });
        if (idx >= 0) rows[idx] = row; else rows.push(row);
        writeQueue(rows);
    }

    function applyLocal(row, pending) {
        const k = queueKey(row);
        const idx = state.attendance.findIndex(function (a) { return queueKey(a) === k; });
        const copy = Object.assign({}, row, { pending: !!pending });
        if (idx >= 0) state.attendance[idx] = copy; else state.attendance.push(copy);
    }

    function paintOfflineBar(message, ok) {
        const rows = readQueue();
        let bar = document.getElementById('offline-bar');
        if (!rows.length && netOnline() && !message) { if (bar) bar.remove(); return; }
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'offline-bar';
            document.body.appendChild(bar);
        }
        if (message) {
            bar.className = 'offline-bar offline-bar--ok';
            bar.textContent = message;
            clearTimeout(paintOfflineBar.timer);
            paintOfflineBar.timer = setTimeout(function () { paintOfflineBar(); }, 3000);
            return;
        }
        const n = rows.length;
        bar.className = netOnline() ? 'offline-bar offline-bar--pending' : 'offline-bar offline-bar--off';
        bar.innerHTML = (netOnline() ? 'فيه ' + n + ' سجل حضور مستني الرفع' : 'أوفلاين — فيه ' + n + ' سجلات مستنية الرفع');
        if (netOnline() && n) {
            const btn = document.createElement('button');
            btn.className = 'btn btn--sm offline-bar__btn';
            btn.type = 'button';
            btn.textContent = 'زامن دلوقتي';
            btn.onclick = function () { syncQueue(false); };
            bar.appendChild(btn);
        }
    }

    let syncing = false;
    async function syncQueue(silent) {
        if (syncing || !netOnline()) { paintOfflineBar(); return; }
        const rows = readQueue();
        if (!rows.length) { paintOfflineBar(); return; }
        syncing = true;
        const left = rows.slice();
        let done = 0;
        for (const row of rows) {
            const payload = {
                student_id: row.student_id,
                session_title: row.session_title,
                session_date: row.session_date,
                status: row.status,
                recorded_by: row.recorded_by,
            };
            const { error } = await sb.from('attendance').upsert(payload, { onConflict: 'student_id,session_date,session_title' });
            if (error) break;
            left.shift();
            done += 1;
            left.forEach(function () {});
            writeQueue(left);
        }
        syncing = false;
        writeQueue(left);
        if (done && !left.length) {
            state.attendance = state.attendance.map(function (a) { return Object.assign({}, a, { pending: false }); });
            paintOfflineBar('تم رفع كل السجلات ✓', true);
            if (state.view === 'attendance' || state.view === 'scan') render();
        } else if (done && !silent) {
            paintOfflineBar();
        }
    }

    /* ---------------- photo upload ---------------- */

    function shrinkImage(file) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onload = function () {
                const img = new Image();
                img.onload = function () {
                    const max = 600;
                    const scale = Math.min(1, max / Math.max(img.width, img.height));
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.round(img.width * scale);
                    canvas.height = Math.round(img.height * scale);
                    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                    canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error('compress')); }, 'image/jpeg', 0.82);
                };
                img.onerror = reject;
                img.src = String(reader.result);
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    async function uploadPhoto(file, studentId) {
        const blob = await shrinkImage(file);
        const path = studentId + '-' + Date.now() + '.jpg';
        const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw error;
        const pub = sb.storage.from('photos').getPublicUrl(path);
        return pub.data.publicUrl;
    }

    boot();
})();
