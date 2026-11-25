import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { QuestionCard } from '../../components/QuestionCard.jsx';
import { FilterBar } from '../../components/FilterBar.jsx';
import { SearchBar } from '../../components/SearchBar.jsx';
import { StateBlock } from '../../components/StateBlock.jsx';
import { CompanyLogo } from '../../components/CompanyLogo.jsx';
import { QuestionSubmissionModal } from '../../components/QuestionSubmissionModal.jsx';
import api from '../../services/api.js';
import './CompanyQuestions.css';

const EMPTY = { year: '', category: '', round: '', difficulty: '' };
const EMPTY_FACETS = { years: [], categories: [], rounds: [], difficulties: [] };
const DEFAULT_OPTIONS = { categories: ['DSA', 'Aptitude', 'DBMS', 'OOP', 'CN', 'Interview', 'Other'],
  rounds: ['Online Assessment', 'Coding Round', 'Technical Assessment', 'Technical Interview', 'HR Interview', 'Other'],
  difficulties: ['Easy', 'Medium', 'Hard'] };

export default function CompanyQuestionsPage() {
  const { companyId } = useParams();
  const [params, setParams] = useSearchParams();

  const [filters, setFilters] = useState({
    year: params.get('year') || '',
    category: params.get('category') || '',
    round: params.get('round') || '',
    difficulty: params.get('difficulty') || ''
  });
  const [search, setSearch] = useState(params.get('search') || '');
  const [questions, setQuestions] = useState([]);
  const [meta, setMeta] = useState({ facets: { years: [], categories: [], rounds: [], difficulties: [] } });
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [showSubmit, setShowSubmit] = useState(false);

  const load = useCallback(() => {
    setStatus('loading');
    const query = Object.fromEntries(
      Object.entries({ ...filters, search }).filter(([, v]) => v)
    );

    // Keep the URL shareable — a student can send a filtered link to a friend.
    setParams(query, { replace: true });

    // Raw axios instance here because we need `meta` (facets) as well as `data`.
    return api
      .get(`/companies/${companyId}/questions`, { params: { ...query, limit: 100 } })
      .then((res) => {
        const payload = res.data ?? res;
        setQuestions(Array.isArray(payload) ? payload : []);
        setMeta(res.meta || { facets: EMPTY_FACETS });
        setStatus('ready');
      })
      .catch((e) => { setError(e.message); setStatus('error'); });
  }, [companyId, filters, search]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const facets = meta.facets || EMPTY_FACETS;
  const groups = [
    { key: 'year', label: 'Year', options: facets.years.map((y) => ({ value: String(y), label: String(y) })) },
    { key: 'category', label: 'Category', options: facets.categories.map((c) => ({ value: c, label: c })) },
    { key: 'round', label: 'Round', options: facets.rounds.map((r) => ({ value: r, label: r })) },
    { key: 'difficulty', label: 'Difficulty', options: facets.difficulties.map((d) => ({ value: d, label: d })) }
  ];

  return (
    <div className="oc-page oc-qbank">
      <Link to={`/portal/companies/${companyId}`} className="oc-qbank__back">
        Back to {meta.company?.name || 'company'}
      </Link>

      <div className="oc-page__head oc-qbank__head">
        <CompanyLogo src={meta.company?.logo} name={meta.company?.name || ''} size={56} />
        <div>
          <h1>{meta.company?.name} question bank</h1>
        </div>
      </div>

      <FilterBar
        groups={groups}
        value={filters}
        onChange={setFilters}
        onReset={() => { setFilters(EMPTY); setSearch(''); }}
      >
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search questions and topics"
          label="Search questions"
        />
      </FilterBar>

      <div className="oc-qbank__share">
        <div>
          <h3>Appeared in this company's assessment?</h3>
          <p>Help future students prepare. Share a question you remember from your assessment, test or interview.</p>
        </div>
        <button type="button" className="oc-btn oc-btn--primary" onClick={() => setShowSubmit(true)}>
          + Share Your Question
        </button>
      </div>

      {showSubmit && (
        <QuestionSubmissionModal
          companyId={companyId}
          companyName={meta.company?.name || 'this company'}
          options={meta.submissionOptions || DEFAULT_OPTIONS}
          onClose={() => setShowSubmit(false)}
          onSubmitted={() => load()}
        />
      )}

      {status === 'ready' && (
        <p className="oc-qbank__count">
          {meta.total} question{meta.total === 1 ? '' : 's'}
          {questions.length < (meta.total || 0) && ` · showing ${questions.length}`}
        </p>
      )}

      {status === 'loading' && <StateBlock kind="loading" rows={4} />}
      {status === 'error' && (
        <StateBlock
          kind="error"
          title="Questions could not load"
          message={error}
          action={<button type="button" className="oc-btn oc-btn--secondary" onClick={load}>Try again</button>}
        />
      )}
      {status === 'ready' && questions.length === 0 && (
        <StateBlock
          kind="empty"
          title="No question matches these filters"
          message="Widen the year or category, or clear the search to see everything on record."
          action={
            <button type="button" className="oc-btn oc-btn--ghost"
              onClick={() => { setFilters(EMPTY); setSearch(''); }}>
              Clear filters
            </button>
          }
        />
      )}

      <div className="oc-qbank__list">
        {questions.map((q) => <QuestionCard key={q.id} question={q} />)}
      </div>
    </div>
  );
}
