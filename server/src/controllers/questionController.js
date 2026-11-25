import Question from '../models/Question.js';
import { findCompany } from './companyController.js';
import { QUESTION_CATEGORIES, QUESTION_ROUNDS, DIFFICULTIES } from '../config/constants.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';
import User from '../models/User.js';
import AdminNotification from '../models/AdminNotification.js';

const shape = (q) => ({
  id: q._id,
  question: q.question,
  year: q.year,
  category: q.category,
  round: q.round || 'Information not available.',
  difficulty: q.difficulty && q.difficulty !== 'Unknown' ? q.difficulty : null,
  topics: q.topics || [],
  // "Previous Questions" / "Student-recalled" — never call these official PYQs.
  source: q.source,
  verified: q.verificationStatus === 'APPROVED',
  verificationStatus: q.verificationStatus,
  isMine: q.__isMine || false,
  company: q.companyId?.name
    ? { id: q.companyId._id, name: q.companyId.name, logo: q.companyId.logo, slug: q.companyId.slug }
    : undefined
});

function buildQuery({ year, category, round, difficulty, search }) {
  const query = {};
  if (year) query.year = { $in: String(year).split(',').map(Number) };
  if (category) query.category = { $in: String(category).split(',') };
  if (round) query.round = { $regex: String(round), $options: 'i' };
  if (difficulty) query.difficulty = { $in: String(difficulty).split(',') };
  if (search) {
    const rx = { $regex: String(search).trim(), $options: 'i' };
    query.$or = [{ question: rx }, { topics: rx }, { round: rx }];
  }
  return query;
}

/**
 * A student sees APPROVED questions plus their own PENDING submissions (so
 * they can see what they sent in), but never anyone else's PENDING or
 * REJECTED content, and never another student's identity.
 */
function visibilityClause(studentId) {
  return {
    $or: [
      { verificationStatus: 'APPROVED' },
      { verificationStatus: 'PENDING', submittedBy: studentId }
    ]
  };
}

/** Facets are computed from the company's approved set, not the filtered set, so
 *  the filter bar does not collapse as the user narrows down. */
async function facetsFor(baseQuery, studentId) {
  const scoped = { $and: [baseQuery, visibilityClause(studentId)] };
  const [years, categories, rounds, difficulties] = await Promise.all([
    Question.distinct('year', scoped),
    Question.distinct('category', scoped),
    Question.distinct('round', scoped),
    Question.distinct('difficulty', scoped)
  ]);
  return {
    years: years.sort((a, b) => b - a),
    categories: categories.sort(),
    rounds: rounds.filter(Boolean).sort(),
    difficulties: difficulties.filter((d) => d && d !== 'Unknown')
  };
}

const tagMine = (items, studentId) =>
  items.map((q) => ({ ...q, __isMine: String(q.submittedBy) === String(studentId) }));

/** GET /api/companies/:id/questions */
export const getCompanyQuestions = asyncHandler(async (req, res) => {
  const company = await findCompany(req.params.id);
  if (!company) throw ApiError.notFound('We do not have a record for that company');

  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 30);
  const query = {
    $and: [{ companyId: company._id }, buildQuery(req.query), visibilityClause(req.user._id)]
  };

  const [items, total, facets] = await Promise.all([
    Question.find(query).sort({ year: -1, category: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Question.countDocuments(query),
    facetsFor({ companyId: company._id }, req.user._id)
  ]);

  ok(res, tagMine(items, req.user._id).map(shape), {
    total, page, limit, facets,
    company: { id: company._id, name: company.name, logo: company.logo, slug: company.slug },
    submissionOptions: { categories: QUESTION_CATEGORIES, rounds: QUESTION_ROUNDS, difficulties: DIFFICULTIES }
  });
});

/** GET /api/questions — cross-company search */
export const listQuestions = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 30);

  const base = buildQuery(req.query);
  if (req.query.company) {
    const company = await findCompany(req.query.company);
    if (!company) throw ApiError.notFound('We do not have a record for that company');
    base.companyId = company._id;
  }
  const query = { $and: [base, visibilityClause(req.user._id)] };

  const [items, total, facets] = await Promise.all([
    Question.find(query)
      .sort({ year: -1, category: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('companyId', 'name logo slug')
      .lean(),
    Question.countDocuments(query),
    facetsFor(base, req.user._id)
  ]);

  ok(res, tagMine(items, req.user._id).map(shape), { total, page, limit, facets });
});

/**
 * POST /api/companies/:companyId/questions — "Share Your Question".
 * submittedBy, submittedAt, verificationStatus and verified are ALWAYS
 * derived server-side from the authenticated user; nothing from the request
 * body can set them, no matter what the client sends.
 */
export const submitQuestion = asyncHandler(async (req, res) => {
  const company = await findCompany(req.params.companyId);
  if (!company) throw ApiError.notFound('We do not have a record for that company');

  const { year, category, round, question, difficulty, topics } = req.body;

  if (!question || String(question).trim().length < 10) {
    throw ApiError.badRequest('Add a bit more detail to the question before submitting.');
  }
  if (!year || Number(year) < 2000 || Number(year) > new Date().getFullYear() + 1) {
    throw ApiError.badRequest('Enter the year this question was asked.');
  }
  if (!QUESTION_CATEGORIES.includes(category)) {
    throw ApiError.badRequest('Choose a valid category.');
  }

  const doc = await Question.create({
    companyId: company._id,
    year: Number(year),
    category,
    round: QUESTION_ROUNDS.includes(round) ? round : (round || '').trim().slice(0, 80),
    question: String(question).trim().slice(0, 2000),
    difficulty: DIFFICULTIES.includes(difficulty) ? difficulty : 'Unknown',
    topics: Array.isArray(topics) ? topics.map(String).slice(0, 10) : [],
    source: 'Student-recalled',
    // Everything below is server-controlled, regardless of what req.body contains.
    submittedBy: req.user._id,
    submittedAt: new Date(),
    verificationStatus: 'PENDING',
    verified: false,
    reviewedBy: null,
    reviewedAt: null
  });

  const admins = await User.find({ role: 'admin' }).select('_id').lean();
  if (admins.length) {
    await AdminNotification.insertMany(admins.map((admin) => ({
      adminId: admin._id,
      questionId: doc._id,
      title: 'Student question needs review',
      message: `A student submitted a question for ${company.name}.`
    })), { ordered: false });
  }

  ok(res, {
    id: doc._id,
    verificationStatus: doc.verificationStatus,
    message: 'Thanks — your question is in for review and will appear once approved.'
  });
});
