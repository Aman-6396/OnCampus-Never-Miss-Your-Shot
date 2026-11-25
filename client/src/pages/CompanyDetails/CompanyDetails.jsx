import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CompanyLogo } from '../../components/CompanyLogo.jsx';
import { StateBlock } from '../../components/StateBlock.jsx';
import { fetchCompany } from '../../services/companyApi.js';
import { orUnavailable } from '../../utils/format.js';
import './CompanyDetails.css';

export default function CompanyDetailsPage() {
  const { companyId } = useParams();
  const navigate = useNavigate();
  const [company, setCompany] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [year, setYear] = useState(null);

  useEffect(() => {
    let live = true;
    setStatus('loading');
    fetchCompany(companyId)
      .then((d) => {
        if (!live) return;
        setCompany(d);
        setYear(d.rounds[0]?.year ?? null);
        setStatus('ready');
      })
      .catch((e) => live && (setError(e.message), setStatus('error')));
    return () => { live = false; };
  }, [companyId]);

  if (status === 'loading') return <div className="oc-page"><StateBlock kind="loading" rows={4} /></div>;
  if (status === 'error') {
    return (
      <div className="oc-page">
        <StateBlock
          kind="error"
          title="We could not open this company"
          message={error}
          action={<Link to="/portal/companies" className="oc-btn oc-btn--secondary">Back to companies</Link>}
        />
      </div>
    );
  }

  const selectedProcess = company.rounds.find((r) => r.year === year);

  return (
    <div className="oc-page oc-detail">
      <Link to="/portal/companies" className="oc-detail__back">Back to companies</Link>

      <header className="oc-detail__hero">
        <CompanyLogo src={company.logo} name={company.name} size={72} />
        <div className="oc-detail__heroText">
          <h1>{company.name}</h1>
          <p className="oc-detail__desc">{company.description}</p>
          <div className="oc-detail__actions">
            <button
              type="button"
              className="oc-btn oc-btn--primary"
              onClick={() => navigate(`/portal/companies/${company.slug}/questions`)}
            >
              Previous questions{company.questionCount ? ` (${company.questionCount})` : ''}
            </button>
            {company.website && (
              <a className="oc-btn oc-btn--ghost" href={company.website} target="_blank" rel="noreferrer">
                Company website
              </a>
            )}
          </div>
        </div>
      </header>

      <section className="oc-detail__section">
        <h2>Basic information</h2>
        <dl className="oc-detail__facts">
          <div><dt>Industry</dt><dd>{orUnavailable(company.industry)}</dd></div>
          <div><dt>Headquarters</dt><dd>{orUnavailable(company.headquarters)}</dd></div>
          <div><dt>Website</dt><dd>{company.website || 'Information not available.'}</dd></div>
          <div>
            <dt>Years on campus</dt>
            <dd>{company.history.length ? company.history.map((h) => h.year).join(', ') : 'Information not available.'}</dd>
          </div>
        </dl>
      </section>

      <section className="oc-detail__section">
        <h2>Placement history</h2>
        <p className="oc-detail__note">
          Figures come from the placement cell's published records. Where a number was never
          published, it is shown as unavailable rather than estimated.
        </p>

        {company.history.length === 0 ? (
          <StateBlock kind="empty" title="No recorded drives" message="This company has no drive on record in the last five years." />
        ) : (
          <div className="oc-history">
            <table>
              <thead>
                <tr>
                  <th scope="col">Year</th>
                  <th scope="col">Students selected</th>
                  <th scope="col">Roles offered</th>
                  <th scope="col">Rounds</th>
                </tr>
              </thead>
              <tbody>
                {company.history.map((h) => (
                  <tr key={h.year}>
                    <th scope="row">{h.year}</th>
                    <td className={h.studentsSelected == null ? 'oc-history__na' : 'oc-history__figure'}>
                      {h.studentsSelected ?? 'Information not available.'}
                    </td>
                    <td>{h.roles ? h.roles.join(', ') : 'Information not available.'}</td>
                    <td>{h.rounds ? h.rounds.length : 'Information not available.'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="oc-detail__section">
        <h2>Recruitment process</h2>
        {company.rounds.length === 0 ? (
          <StateBlock kind="empty" title="Process not recorded" message="No round-by-round record exists for this company yet." />
        ) : (
          <>
            <p className="oc-detail__note">
              The process changes between years. Pick a year to see the rounds exactly as they ran.
            </p>
            <div className="oc-detail__years">
              {company.rounds.map((r) => (
                <button
                  key={r.year}
                  type="button"
                  aria-pressed={year === r.year}
                  className={`oc-chip${year === r.year ? ' oc-chip--on' : ''}`}
                  onClick={() => setYear(r.year)}
                >
                  {r.year}
                </button>
              ))}
            </div>

            <ol className="oc-rounds">
              {selectedProcess?.rounds.map((r) => (
                <li key={r.roundNumber} className="oc-round">
                  <span className="oc-round__num">{r.roundNumber}</span>
                  <div>
                    <h3>{r.roundName}</h3>
                    <p className="oc-round__type">{r.roundType}
                      {r.durationMinutes ? ` · ${r.durationMinutes} minutes` : ''}
                      {r.eliminationRound ? ' · eliminating' : ''}
                    </p>
                    <p className="oc-round__desc">{r.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
