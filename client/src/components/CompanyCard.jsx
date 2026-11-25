import { Link } from 'react-router-dom';
import { CompanyLogo } from './CompanyLogo.jsx';
import './CompanyCard.css';

export function CompanyCard({ company }) {
  const { years, available } = company.placementHistory;
  const span = available
    ? years.length > 1
      ? `Visited ${years[years.length - 1]}–${years[0]}`
      : `Visited ${years[0]}`
    : 'Placement history not available.';

  return (
    <article className="oc-company">
      <header className="oc-company__head">
        <CompanyLogo src={company.logo} name={company.name} size={52} />
        <div>
          <h3>{company.name}</h3>
          <p className="oc-company__industry">{company.industry || 'Information not available.'}</p>
        </div>
      </header>

      <p className="oc-company__desc">{company.description || 'Information not available.'}</p>

      <p className="oc-company__meta">
        {span}
        {company.questionCount > 0 && ` · ${company.questionCount} questions on record`}
      </p>

      <Link to={`/portal/companies/${company.slug}`} className="oc-btn oc-btn--secondary oc-company__cta">
        Explore company
      </Link>
    </article>
  );
}
