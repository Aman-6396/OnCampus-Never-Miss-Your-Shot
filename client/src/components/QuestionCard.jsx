import { CompanyLogo } from './CompanyLogo.jsx';
import './QuestionCard.css';

export function QuestionCard({ question, showCompany = false }) {
  const pending = question.isMine && question.verificationStatus === 'PENDING';
  return (
    <article className={`oc-question${pending ? ' oc-question--pending' : ''}`}>
      <p className="oc-question__text">{question.question}</p>

      <div className="oc-question__meta">
        {pending && <span className="oc-tag oc-tag--critical">Pending review · only visible to you</span>}
        {showCompany && question.company && (
          <span className="oc-question__company">
            <CompanyLogo src={question.company.logo} name={question.company.name} size={20} />
            {question.company.name}
          </span>
        )}
        <span className="oc-tag oc-tag--info">{question.category}</span>
        <span className="oc-tag">{question.year}</span>
        {question.round && question.round !== 'Information not available.' && (
          <span className="oc-tag">{question.round}</span>
        )}
        {question.difficulty && (
          <span className={`oc-tag oc-difficulty oc-difficulty--${question.difficulty.toLowerCase()}`}>
            {question.difficulty}
          </span>
        )}
      </div>
    </article>
  );
}
