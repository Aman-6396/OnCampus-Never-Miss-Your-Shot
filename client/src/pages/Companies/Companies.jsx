import { useCallback, useEffect, useMemo, useState } from 'react';
import { CompanyCard } from '../../components/CompanyCard.jsx';
import { SearchBar } from '../../components/SearchBar.jsx';
import { StateBlock } from '../../components/StateBlock.jsx';
import { fetchCompanies } from '../../services/companyApi.js';
import './Companies.css';

export default function CompaniesPage() {
  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('');
  const [companies, setCompanies] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setStatus('loading');
    return fetchCompanies({ search: search || undefined, industry: industry || undefined, limit: 60 })
      .then((data) => { setCompanies(data); setStatus('ready'); })
      .catch((e) => { setError(e.message); setStatus('error'); });
  }, [search, industry]);

  useEffect(() => { load(); }, [load]);

  const industries = useMemo(
    () => [...new Set(companies.map((c) => c.industry).filter(Boolean))].sort(),
    [companies]
  );

  return (
    <div className="oc-page">
      <div className="oc-page__head">
        <h1>Company knowledge</h1>
      </div>

      <div className="oc-companies__bar">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search by company name"
          label="Search companies"
        />
        {industries.length > 1 && (
          <div className="oc-companies__industries">
            {industries.map((i) => (
              <button
                key={i}
                type="button"
                aria-pressed={industry === i}
                className={`oc-chip${industry === i ? ' oc-chip--on' : ''}`}
                onClick={() => setIndustry(industry === i ? '' : i)}
              >
                {i}
              </button>
            ))}
          </div>
        )}
      </div>

      {status === 'loading' && <StateBlock kind="loading" rows={3} />}
      {status === 'error' && (
        <StateBlock
          kind="error"
          title="Companies could not load"
          message={error}
          action={<button type="button" className="oc-btn oc-btn--secondary" onClick={load}>Try again</button>}
        />
      )}
      {status === 'ready' && companies.length === 0 && (
        <StateBlock
          kind="empty"
          title="No company matches that"
          message="Try a shorter search, or clear the industry filter."
          action={
            <button type="button" className="oc-btn oc-btn--ghost"
              onClick={() => { setSearch(''); setIndustry(''); }}>
              Clear filters
            </button>
          }
        />
      )}

      <div className="oc-companies__grid">
        {companies.map((c) => <CompanyCard key={c.id} company={c} />)}
      </div>
    </div>
  );
}
