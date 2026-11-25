import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { RepeatableFieldList } from '../../components/RepeatableFieldList.jsx';
import { LoadingState } from '../../components/LoadingState.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import {
  fetchMyProfile, updateMyProfile, uploadResume, parseResume, downloadMyResume, openMyResume
} from '../../services/profileApi.js';
import { formatDate } from '../../utils/format.js';
import './Profile.css';

const WORK_FIELDS = [
  { key: 'company', label: 'Company' },
  { key: 'position', label: 'Position' },
  { key: 'description', label: 'What you did', wide: true }
];
const EDU_FIELDS = [
  { key: 'degree', label: 'Qualification' },
  { key: 'score', label: 'Score' },
  { key: 'year', label: 'Year' }
];
const SOCIAL_FIELDS = [
  { key: 'platform', label: 'Platform', placeholder: 'e.g. LeetCode' },
  { key: 'url', label: 'Link', placeholder: 'https://…' }
];
const BRANCH_OPTIONS = ['CSE', 'IT', 'AIDS', 'AIML', 'EEE'];
const BATCH_OPTIONS = ['2024', '2025', '2026', '2027', '2028'];

function fieldsFromResume(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const joined = lines.join('\n');
  const parsed = {};
  const firstMatch = (pattern) => {
    const match = joined.match(pattern);
    return (match?.[1] || match?.[0])?.trim();
  };
  const email = firstMatch(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
  const phone = firstMatch(/(?:\+?\d[\d\s().-]{8,}\d)/);
  const rawUrls = [...joined.matchAll(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/[^\s|,)]+|github\.com\/[^\s|,)]+|(?:[a-z0-9-]+\.)+(?:dev|com|org|net|io)(?:\/[^\s|,)]*)?)/gi)]
    .filter((m) => joined[m.index - 1] !== '@')
    .map((m) => m[0].replace(/[.;]+$/, ''));
  const urls = [...new Set(rawUrls.map((url) => /^https?:\/\//i.test(url) ? url : `https://${url}`))];
  const linkedin = urls.find((url) => /linkedin\.com/i.test(url));
  const github = urls.find((url) => /github\.com/i.test(url));
  const explicitName = firstMatch(/\b(?:name|candidate name)\s*[:\-]\s*([^\n|]+)/i);
  const excludedNameWords = /resume|curriculum|vitae|profile|objective|summary|experience|education|skills|projects|contact|software|engineer|engineering|developer|intern|analyst|manager|consultant|student|specialist|designer|professional|administrator|bachelor|master|technology|science|business|management|data|marketing/i;
  const contactLineIndex = lines.findIndex((line) => /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|linkedin\.com|github\.com|\+?\d[\d\s().-]{8,}\d/i.test(line));
  const nameCandidates = lines.slice(0, 12).map((line, index) => ({ line, index }))
    .filter(({ line }) => line.length <= 60 && /^[A-Za-z][A-Za-z.'-]+(?:\s+[A-Za-z][A-Za-z.'-]+){1,3}$/.test(line) && !excludedNameWords.test(line));
  nameCandidates.sort((a, b) => {
    const proximity = (candidate) => contactLineIndex < 0 ? candidate.index : Math.abs(contactLineIndex - candidate.index);
    return proximity(a) - proximity(b) || a.line.length - b.line.length;
  });
  const headerName = lines.slice(0, 4).map((line) => line.split(/[\t|•]/)[0].trim())
    .find((part) => /^[A-Za-z][A-Za-z.'-]+(?:\s+[A-Za-z][A-Za-z.'-]+){1,2}$/.test(part) && !excludedNameWords.test(part));
  const name = explicitName || headerName || nameCandidates[0]?.line;
  if (name) {
    const parts = name.split(/\s+/); parsed.firstName = parts.shift(); parsed.lastName = parts.join(' ');
  }
  if (email) parsed.email = email;
  if (phone) parsed.phone = phone.replace(/\s+/g, ' ').trim();
  if (linkedin) parsed.linkedinLink = linkedin.replace(/[.;]+$/, '');
  if (github) parsed.githubLink = github.replace(/[.;]+$/, '');
  if (!linkedin && !github && urls.length) parsed.codingProfileLink = urls.find((url) => /leetcode|codeforces|hackerrank|geeksforgeeks/i.test(url)) || urls[0];
  const otherLinks = urls.filter((url) => url !== linkedin && url !== github && url !== parsed.codingProfileLink);
  if (otherLinks.length) parsed.additionalSocial = otherLinks.map((url) => ({
    platform: url.match(/^https?:\/\/([^/]+)/i)?.[1]?.replace(/^www\./i, '') || 'Website', url
  }));

  const labeled = (label, pattern = '[^\\n|]+') => firstMatch(new RegExp(`(?:${label})[ \\t]*(?::|\\-|\\s)[ \\t]*(${pattern})`, 'i'));
  const roll = labeled('(?:enrollment|roll\\s*(?:no|number)|registration\\s*(?:no|number))', '[A-Za-z0-9/-]+');
  const cgpa = labeled('(?:CGPA|CPI)', '\\d+(?:\\.\\d+)?')
    || firstMatch(/(\d+(?:\.\d+)?)\s*(?:CGPA|CPI)\b/i);
  const batch = labeled('(?:batch|passing\\s*year|graduation\\s*year)', '20\\d{2}')
    || firstMatch(/\b(20\d{2})\s*(?:batch|passing|graduat)/i);
  let branch = labeled('(?:branch|department|major)', '[^\\n|]+');
  const college = labeled('(?:college|institute|institution|school)(?:\\s*name)?', '[^\\n|]+');
  const university = labeled('university(?:\\s*name)?', '[^\\n|]+');
  if (roll) parsed.rollNumber = roll.replace(/\D/g, '');
  if (cgpa && Number(cgpa) <= 10) parsed.cgpa = cgpa;
  if (batch && BATCH_OPTIONS.includes(batch)) parsed.batchYear = batch;
  const educationHeading = lines.findIndex((line) => /^education$/i.test(line));
  const internshipHeading = lines.findIndex((line) => /^(?:internship|work experience|experience)$/i.test(line));
  const sectionEnd = (start) => {
    if (start < 0) return lines.length;
    const next = lines.findIndex((line, index) => index > start && /^[A-Z][A-Z &/]{2,}$/.test(line));
    return next < 0 ? lines.length : next;
  };
  const educationLines = educationHeading < 0 ? lines : lines.slice(educationHeading + 1, sectionEnd(educationHeading));
  const degreeLine = educationLines.find((line) => /B\.?Tech|B\.?E\.?|Bachelor/i.test(line));
  const schoolLine = educationLines.find((line) => /(?:institute|college|university|school|technology)/i.test(line) && !/affiliated/i.test(line));
  const affiliatedLine = educationLines.find((line) => /affiliated to/i.test(line));
  if (!college && schoolLine) parsed.collegeName = schoolLine.split('|')[0].trim();
  if (affiliatedLine) parsed.universityName = affiliatedLine.replace(/^affiliated to\s*/i, '').split(',')[0].trim();
  if (degreeLine) {
    const degreeBranch = degreeLine.match(/computer science and engineering|information technology|computer science/i)?.[0];
    if (!branch && degreeBranch) branch = degreeBranch;
    const degreeDates = degreeLine.match(/20\d{2}\s*[–—-]\s*(20\d{2})/);
    if (!batch && degreeDates && BATCH_OPTIONS.includes(degreeDates[1])) parsed.batchYear = degreeDates[1];
  }
  if (branch) {
    const normalized = branch.toUpperCase().replace(/COMPUTER SCIENCE.*|INFORMATION TECHNOLOGY.*/, (s) => s.startsWith('COMPUTER') ? 'CSE' : 'IT');
    const match = BRANCH_OPTIONS.find((option) => normalized.includes(option));
    if (match) parsed.branch = match;
  }
  if (college) parsed.collegeName = college;
  if (university) parsed.universityName = university;
  const schoolAfter = (index) => index >= 0
    ? lines.slice(index + 1, index + 4).find((line) => !/\d{2,4}(?:\.\d+)?\s*%|\b(?:board|cbse|icse)\b/i.test(line))?.split('|')[0].trim()
    : null;
  const twelfthIndex = lines.findIndex((line) => /class\s*xii|12th|senior secondary/i.test(line));
  const tenthIndex = lines.findIndex((line) => /class\s*x(?!i)|10th/i.test(line));
  const twelfthSchool = labeled('(?:(?:class\\s*xii|12th)\\s*)?(?:school|institution)(?:\\s*name)?', '[^\\n|]+') || schoolAfter(twelfthIndex);
  const tenthSchool = labeled('(?:(?:class\\s*x(?!i)|10th)\\s*)?(?:school|institution)(?:\\s*name)?', '[^\\n|]+') || schoolAfter(tenthIndex);
  const rowYear = (index) => index >= 0 ? lines[index].match(/20\d{2}\s*[–—-]\s*(20\d{2})/)?.[1] : null;
  const yearFromRow = (index) => rowYear(index);
  const twelfthYear = yearFromRow(twelfthIndex) || firstMatch(/(?:class\s*xii|12th|higher\s*secondary)[^\n]{0,80}?\b(20\d{2})\b/i) || labeled('(?:class\\s*xii|12th)\\s*(?:passing\\s*)?year', '20\\d{2}');
  const tenthYear = yearFromRow(tenthIndex) || firstMatch(/(?:class\s*x(?!i)|10th|secondary)[^\n]{0,80}?\b(20\d{2})\b/i) || labeled('(?:class\\s*x|10th)\\s*(?:passing\\s*)?year', '20\\d{2}');
  if (twelfthSchool) parsed.twelfthSchoolName = twelfthSchool;
  if (tenthSchool) parsed.tenthSchoolName = tenthSchool;
  if (twelfthYear) parsed.twelfthPassingYear = twelfthYear;
  if (tenthYear) parsed.tenthPassingYear = tenthYear;
  const twelfth = joined.match(/(?:class\s*xii|12th|higher\s*secondary)[^\n]{0,80}?(\d{2,3}(?:\.\d+)?\s*%?)/i)
    || joined.match(/(?:12th|higher\s*secondary)[^\n]*?(\d{2,3}(?:\.\d+)?\s*%?)/i);
  const tenth = joined.match(/(?:class\s*x(?!i)|10th|secondary)[^\n]{0,80}?(\d{2,3}(?:\.\d+)?\s*%?)/i);
  const percentageOnLineAfter = (index) => index >= 0 ? lines.slice(index, index + 4).map((line) => line.match(/(\d{2,3}(?:\.\d+)?)\s*%/)).find(Boolean)?.[1] : null;
  const twelfthScore = percentageOnLineAfter(twelfthIndex) || twelfth?.[1];
  const tenthScore = percentageOnLineAfter(tenthIndex) || tenth?.[1];
  if (twelfthScore) parsed.twelfthPercentage = twelfthScore.replace(/\s*%$/, '');
  if (tenthScore) parsed.tenthPercentage = tenthScore.replace(/\s*%$/, '');
  const qualification = joined.match(/(?:B\.?Tech|B\.?E\.?|M\.?Tech|M\.?S\.?|M\.?B\.?A\.?|Bachelor(?:'s)?|Master(?:'s)?)[^\n|]{0,100}/i)?.[0]?.trim();
  const qualificationYear = qualification && qualification.match(/20\d{2}/)?.[0];
  const qualifications = [];
  if (qualification) qualifications.push({ degree: qualification.replace(/\s*[-|,]?\s*20\d{2}.*$/, '').trim(), score: cgpa || '', year: degreeLine?.match(/20\d{2}\s*[–—-]\s*(20\d{2})/)?.[1] || qualificationYear || '' });
  const certificationHeading = lines.findIndex((line) => /^certifications?$/i.test(line));
  if (certificationHeading >= 0) {
    for (const line of lines.slice(certificationHeading + 1, sectionEnd(certificationHeading))) {
      const certification = line.replace(/^[•*-]\s*/, '').trim();
      if (!certification) continue;
      qualifications.push({ degree: certification.replace(/,?\s*20\d{2}.*$/, '').trim(), score: '', year: certification.match(/20\d{2}/)?.[0] || '' });
    }
  }
  if (qualifications.length) parsed.additionalEducation = qualifications;
  if (internshipHeading >= 0) {
    const expLines = lines.slice(internshipHeading + 1, sectionEnd(internshipHeading));
    const entryIndex = expLines.findIndex((line) => !/^[•*-]/.test(line));
    if (entryIndex >= 0) {
      const entry = expLines[entryIndex];
      const companyMatch = entry.match(/[–—-]\s*(.+?)(?=\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|$)/i);
      const position = entry.split(/[–—-]/)[0].trim();
      const description = expLines.slice(entryIndex + 1).filter((line) => /^[•*-]/.test(line)).map((line) => line.replace(/^[•*-]\s*/, '')).join(' ');
      parsed.workExperience = [{ company: companyMatch?.[1]?.trim() || '', position, description }];
    }
  }
  return parsed;
}

/** One labelled input; read-only (and visually flat) until the student clicks Edit. */
function Field({ label, name, form, set, editing, type = 'text', options, readOnly = false, hint, error, required = false, min, max, step, inputMode, pattern }) {
  const locked = !editing || readOnly;
  return (
    <label className="oc-field">
      <span>{label}{required && <em> *</em>}{readOnly && editing && <em> · set by your account</em>}</span>
      {options ? <select
        name={name}
        value={form[name] ?? ''}
        disabled={locked}
        required={editing && required}
        aria-invalid={!!error}
        aria-describedby={error ? `${name}-error` : undefined}
        onChange={(e) => set(name, e.target.value)}
      >
        <option value="">Choose {label.toLowerCase()}</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select> : <input
        type={type}
        name={name}
        min={min}
        max={max}
        step={step}
        inputMode={inputMode}
        pattern={pattern}
        value={form[name] ?? ''}
        disabled={locked}
        required={editing && required}
        aria-invalid={!!error}
        aria-describedby={error ? `${name}-error` : undefined}
        onChange={(e) => set(name, e.target.value)}
      />}
      {hint && editing && !readOnly && <small>{hint}</small>}
      {error && <small className="oc-field__error" id={`${name}-error`}>{error}</small>}
    </label>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState({});
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState(null);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [parsingResume, setParsingResume] = useState(false);
  const [pendingResume, setPendingResume] = useState(null);
  const [resumeUpdatedForPendingApply, setResumeUpdatedForPendingApply] = useState(false);
  const fileRef = useRef(null);
  const resumeSectionRef = useRef(null);
  const [pendingApplyDrive, setPendingApplyDrive] = useState(() => sessionStorage.getItem('oncampus.pendingApplyDrive') || '');

  const load = useCallback(() => {
    setStatus('loading');
    fetchMyProfile()
      .then((p) => { setProfile(p); setForm(p); setStatus('ready'); })
      .catch((e) => { setError(e.message); setStatus('error'); });
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    if (status === 'ready' && params.get('focus') === 'resume') {
      window.setTimeout(() => resumeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
    }
  }, [status, params]);

  const set = (key, value) => {
    if (key === 'rollNumber') value = String(value).replace(/\D/g, '');
    setForm((f) => ({ ...f, [key]: value }));
    setValidationErrors((current) => {
      const next = { ...current, [key]: undefined };
      if (['linkedinLink', 'githubLink', 'codingProfileLink'].includes(key)) next.linkedinLink = undefined;
      return next;
    });
  };

  const validateProfile = () => {
    const errors = {};
    if (!String(form.firstName || '').trim()) errors.firstName = 'Enter your first name.';
    if (!String(form.lastName || '').trim()) errors.lastName = 'Enter your last name.';
    if (!String(form.email || '').trim()) errors.email = 'Your account email is missing.';
    if (!String(form.phone || '').trim()) errors.phone = 'Enter your phone number.';
    if (!String(form.rollNumber || '').trim()) errors.rollNumber = 'Enter your enrollment number.';
    if (form.cgpa === '' || form.cgpa == null || !Number.isFinite(Number(form.cgpa)) || Number(form.cgpa) < 0 || Number(form.cgpa) > 10) errors.cgpa = 'Enter your college CGPA from 0 to 10.';
    if (!Number.isInteger(Number(form.batchYear)) || Number(form.batchYear) < 2024 || Number(form.batchYear) > 2028) errors.batchYear = 'Choose your passing batch from 2024 to 2028.';
    if (!String(form.branch || '').trim()) errors.branch = 'Enter your branch.';
    if (!String(form.collegeName || '').trim()) errors.collegeName = 'Enter your college name.';
    if (!String(form.universityName || '').trim()) errors.universityName = 'Enter your university name.';
    const socialLinks = [form.linkedinLink, form.githubLink, form.codingProfileLink].filter(Boolean);
    const hasValidSocialLink = socialLinks.some((link) => {
      try { return ['http:', 'https:'].includes(new URL(link).protocol); }
      catch { return false; }
    });
    if (!hasValidSocialLink) errors.linkedinLink = 'Add at least one valid social profile URL.';
    if (!pendingResume && !profile.resume) errors.resume = 'Upload your resume before saving your profile.';
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const save = async () => {
    if (!validateProfile()) {
      setNote({ tone: 'error', text: 'Complete the required fields marked below.' });
      return;
    }
    setSaving(true); setNote(null);
    try {
      let savedResume = profile.resume;
      if (pendingResume) {
        setResumeBusy(true);
        savedResume = await uploadResume(pendingResume);
      }
      const payload = {
        rollNumber: form.rollNumber, branch: form.branch,
        batchYear: form.batchYear === '' || form.batchYear == null ? null : Number(form.batchYear),
        cgpa: form.cgpa === '' || form.cgpa == null ? null : Number(form.cgpa),
        firstName: form.firstName, lastName: form.lastName, phone: form.phone,
        collegeName: form.collegeName, universityName: form.universityName,
        twelfthPercentage: form.twelfthPercentage, twelfthPassingYear: form.twelfthPassingYear, twelfthSchoolName: form.twelfthSchoolName,
        tenthPercentage: form.tenthPercentage, tenthPassingYear: form.tenthPassingYear, tenthSchoolName: form.tenthSchoolName,
        linkedinLink: form.linkedinLink, githubLink: form.githubLink, codingProfileLink: form.codingProfileLink,
        additionalSocial: form.additionalSocial, workExperience: form.workExperience,
        additionalEducation: form.additionalEducation
      };
      const saved = await updateMyProfile(payload);
      if (savedResume) saved.resume = savedResume;
      setProfile(saved); setForm(saved); setEditing(false);
      setPendingResume(null);
      setValidationErrors({});
      setNote({ tone: 'ok', text: 'Profile saved.' });
      if (pendingApplyDrive && pendingResume) setResumeUpdatedForPendingApply(true);
    } catch (e) {
      setValidationErrors(e.details || {});
      setNote({ tone: 'error', text: e.message || 'Your profile could not be saved. Please try again.' });
    } finally {
      setResumeBusy(false);
      setSaving(false);
    }
  };

  const cancel = () => { setForm(profile); setPendingResume(null); setEditing(false); setNote(null); setValidationErrors({}); };

  const onResumePicked = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf') return setNote({ tone: 'error', text: 'Your resume must be a PDF.' });
    if (file.size > 8 * 1024 * 1024) return setNote({ tone: 'error', text: 'That file is over 8 MB. Choose a smaller PDF.' });
    if (!editing) return;
    setPendingResume(file);
    setValidationErrors((current) => ({ ...current, resume: undefined }));
    setNote({ tone: 'ok', text: 'Resume selected. Save your profile to upload it.' });
  };

  const onParseResume = async () => {
    if (!pendingResume && !profile.resume) return;
    setParsingResume(true); setNote(null);
    try {
      const { text } = await parseResume(pendingResume || undefined);
      const parsed = fieldsFromResume(text || '');
      const count = Object.keys(parsed).length;
      if (!count) {
        setNote({ tone: 'error', text: 'No profile details could be confidently identified. You can continue filling the fields manually.' });
        return;
      }
      setEditing(true);
      setForm((current) => ({
        ...current,
        ...parsed,
        ...(parsed.additionalSocial?.length ? {
          additionalSocial: [...(current.additionalSocial || []), ...parsed.additionalSocial.filter((link) => !(current.additionalSocial || []).some((item) => item.url === link.url))]
        } : {}),
        ...(current.workExperience?.length ? { workExperience: current.workExperience } : {}),
        ...(current.additionalEducation?.length ? { additionalEducation: current.additionalEducation } : {})
      }));
      setValidationErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !(key in parsed))));
      setNote({ tone: 'ok', text: `Parsed ${count} detail${count === 1 ? '' : 's'}. Review and edit the fields before saving.` });
    } catch (e) {
      setNote({ tone: 'error', text: e.message || 'The resume could not be parsed. You can fill the fields manually.' });
    } finally { setParsingResume(false); }
  };

  if (status === 'loading') return <div className="oc-page"><LoadingState rows={4} /></div>;
  if (status === 'error') return <div className="oc-page"><ErrorState title="Your profile could not load" message={error} onRetry={load} /></div>;

  const fp = { form, set, editing };

  return (
    <div className="oc-page oc-profile">
      <div className="oc-page__head oc-profile__head">
        <div>
          <h1>Your profile</h1>
        </div>
        {!editing ? (
          <button type="button" className="oc-btn oc-btn--primary" onClick={() => { setEditing(true); setNote(null); }}>
            Edit profile
          </button>
        ) : (
          <div className="oc-profile__actions">
            <button type="button" className="oc-btn oc-btn--primary" disabled={saving} onClick={save}>
              {saving ? 'Saving' : 'Save changes'}
            </button>
            <button type="button" className="oc-btn oc-btn--ghost" disabled={saving} onClick={cancel}>Cancel</button>
          </div>
        )}
      </div>

      {note && <p className={`oc-banner oc-banner--${note.tone}`} role="status">{note.text}</p>}

      <section className="oc-card oc-profile__section" aria-labelledby="p-personal">
        <h2 id="p-personal">Personal details</h2>
        <div className="oc-profile__grid">
          <Field {...fp} label="First name" name="firstName" required error={validationErrors.firstName} />
          <Field {...fp} label="Last name" name="lastName" required error={validationErrors.lastName} />
          <Field {...fp} label="Phone" name="phone" type="tel" required readOnly={profile.phoneVerified} error={validationErrors.phone} />
          <Field {...fp} label="Email" name="email" type="email" required readOnly error={validationErrors.email} />
          <Field {...fp} label="Enrollment number" name="rollNumber" inputMode="numeric" pattern="[0-9]*" required error={validationErrors.rollNumber} />
          <Field {...fp} label="Batch year" name="batchYear" options={BATCH_OPTIONS} required error={validationErrors.batchYear} />
          <Field {...fp} label="Branch" name="branch" options={BRANCH_OPTIONS} required error={validationErrors.branch} />
        </div>
      </section>

      <section className="oc-card oc-profile__section" aria-labelledby="p-edu">
        <h2 id="p-edu">Education <em className="oc-profile__required-flag">· required</em></h2>
        <p className="oc-profile__required-note">Complete your college details before saving your profile. Class X, Class XII, and additional qualifications are optional.</p>
        <div className="oc-profile__grid">
          <Field {...fp} label="College CGPA" name="cgpa" type="number" min="0" max="10" step="0.01" required error={validationErrors.cgpa} />
          <Field {...fp} label="College name" name="collegeName" required error={validationErrors.collegeName} />
          <Field {...fp} label="University name" name="universityName" required error={validationErrors.universityName} />
        </div>
        <h3 className="oc-profile__sub">Class XII</h3>
        <div className="oc-profile__grid">
          <Field {...fp} label="Percentage" name="twelfthPercentage" />
          <Field {...fp} label="Passing year" name="twelfthPassingYear" />
          <Field {...fp} label="School name" name="twelfthSchoolName" />
        </div>
        <h3 className="oc-profile__sub">Class X</h3>
        <div className="oc-profile__grid">
          <Field {...fp} label="Percentage" name="tenthPercentage" />
          <Field {...fp} label="Passing year" name="tenthPassingYear" />
          <Field {...fp} label="School name" name="tenthSchoolName" />
        </div>
        <h3 className="oc-profile__sub">Additional qualifications</h3>
        <RepeatableFieldList
          items={form.additionalEducation} fields={EDU_FIELDS} editing={editing}
          onChange={(v) => set('additionalEducation', v)}
          addLabel="Add qualification" emptyText="No additional qualifications added."
        />
      </section>

      <section className="oc-card oc-profile__section" aria-labelledby="p-work">
        <h2 id="p-work">Work experience</h2>
        <RepeatableFieldList
          items={form.workExperience} fields={WORK_FIELDS} editing={editing}
          onChange={(v) => set('workExperience', v)}
          addLabel="Add experience" emptyText="No work experience added."
        />
      </section>

      <section className="oc-card oc-profile__section" aria-labelledby="p-social">
        <h2 id="p-social">Social links</h2>
        <p className="oc-profile__required-note">Add at least one valid URL from these profiles to complete your profile.</p>
        <div className="oc-profile__grid">
          <Field {...fp} label="LinkedIn" name="linkedinLink" type="url" />
          <Field {...fp} label="GitHub" name="githubLink" type="url" />
          <Field {...fp} label="Coding profile" name="codingProfileLink" type="url" />
        </div>
        {validationErrors.linkedinLink && <p className="oc-field__error" role="alert">{validationErrors.linkedinLink}</p>}
        <h3 className="oc-profile__sub">Other links</h3>
        <RepeatableFieldList
          items={form.additionalSocial} fields={SOCIAL_FIELDS} editing={editing}
          onChange={(v) => set('additionalSocial', v)}
          addLabel="Add link" emptyText="No other links added."
        />
      </section>

      <section ref={resumeSectionRef} className="oc-card oc-profile__section" aria-labelledby="p-resume">
        <h2 id="p-resume">Resume <em className="oc-profile__required-flag">· required</em></h2>
        {pendingResume ? (
          <p className="oc-profile__resume"><strong>{pendingResume.name}</strong><span>Ready to upload when you save changes</span></p>
        ) : profile.resume ? (
          <p className="oc-profile__resume">
            <strong>{profile.resume.fileName}</strong>
            <span>Uploaded {formatDate(profile.resume.uploadedAt)}</span>
          </p>
        ) : (
          <p className="oc-profile__resume oc-profile__resume--none">No resume uploaded yet. PDF, up to 8 MB.</p>
        )}
        <div className="oc-profile__actions">
          <input ref={fileRef} type="file" accept="application/pdf" hidden onChange={onResumePicked} data-testid="resume-input" />
          <button type="button" className="oc-btn oc-btn--secondary" disabled={!editing || resumeBusy || saving} onClick={() => fileRef.current?.click()}>
            {resumeBusy ? 'Uploading' : profile.resume ? 'Replace resume' : 'Upload resume'}
          </button>
          {(pendingResume || profile.resume) && <button type="button" className="oc-btn oc-btn--ghost" disabled={parsingResume || resumeBusy || saving} onClick={onParseResume}>
            {parsingResume ? 'Parsing resume…' : 'Parse resume'}
          </button>}
          {pendingApplyDrive && profile.resume && resumeUpdatedForPendingApply && <button type="button" className="oc-btn oc-btn--primary" onClick={() => {
            const driveId = pendingApplyDrive;
            sessionStorage.removeItem('oncampus.pendingApplyDrive');
            setPendingApplyDrive('');
            navigate(`/portal/placement-drives?applyDrive=${encodeURIComponent(driveId)}`);
          }}>Continue application</button>}
          {profile.resume && (
            <>
              <button type="button" className="oc-btn oc-btn--ghost" onClick={() => openMyResume().catch((e) => setNote({ tone: 'error', text: e.message }))}>
                View
              </button>
              <button type="button" className="oc-btn oc-btn--ghost" onClick={() => downloadMyResume(profile.resume.fileName).catch((e) => setNote({ tone: 'error', text: e.message }))}>
                Download
              </button>
            </>
          )}
        </div>
        {validationErrors.resume && <p className="oc-field__error oc-profile__resume-error" role="alert">{validationErrors.resume}</p>}
      </section>
    </div>
  );
}
