import mongoose from 'mongoose';
import Company from '../models/Company.js';
import PlacementHistory from '../models/PlacementHistory.js';
import RecruitmentRound from '../models/RecruitmentRound.js';
import Question from '../models/Question.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';

const FIVE_YEARS = 5;

/** Accepts either an ObjectId or a slug, so URLs can stay readable. */
async function findCompany(idOrSlug) {
  const byId = mongoose.isValidObjectId(idOrSlug)
    ? await Company.findById(idOrSlug)
    : null;
  return byId || Company.findOne({ slug: String(idOrSlug).toLowerCase() });
}

export const listCompanies = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(60, parseInt(req.query.limit) || 24);

  const query = {};
  if (req.query.search) query.name = { $regex: req.query.search.trim(), $options: 'i' };
  if (req.query.industry) query.industry = req.query.industry;

  const [companies, total] = await Promise.all([
    Company.find(query).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Company.countDocuments(query)
  ]);

  const ids = companies.map((c) => c._id);
  const [history, questionCounts] = await Promise.all([
    PlacementHistory.find({ companyId: { $in: ids } }).select('companyId year dataAvailable').lean(),
    Question.aggregate([{ $match: { companyId: { $in: ids } } }, { $group: { _id: '$companyId', n: { $sum: 1 } } }])
  ]);

  const yearsBy = history.reduce((acc, h) => {
    (acc[h.companyId] ||= []).push(h.year);
    return acc;
  }, {});
  const qBy = questionCounts.reduce((acc, q) => ({ ...acc, [q._id]: q.n }), {});

  ok(
    res,
    companies.map((c) => {
      const years = (yearsBy[c._id] || []).sort((a, b) => b - a);
      return {
        id: c._id,
        name: c.name,
        slug: c.slug,
        logo: c.logo,
        description: c.description,
        industry: c.industry,
        headquarters: c.headquarters,
        placementHistory: years.length
          ? { available: true, years: years.slice(0, FIVE_YEARS), latestYear: years[0] }
          : { available: false, years: [], latestYear: null },
        questionCount: qBy[c._id] || 0
      };
    }),
    { total, page, limit }
  );
});

export const getCompany = asyncHandler(async (req, res) => {
  const company = await findCompany(req.params.id);
  if (!company) throw ApiError.notFound('We do not have a record for that company');

  const [history, rounds, questionCount] = await Promise.all([
    PlacementHistory.find({ companyId: company._id }).sort({ year: -1 }).limit(FIVE_YEARS).lean(),
    RecruitmentRound.find({ companyId: company._id }).sort({ year: -1, roundNumber: 1 }).lean(),
    Question.countDocuments({ companyId: company._id })
  ]);

  ok(res, {
    id: company._id,
    name: company.name,
    slug: company.slug,
    logo: company.logo,
    description: company.description || 'Information not available.',
    website: company.website || null,
    industry: company.industry || 'Information not available.',
    headquarters: company.headquarters || 'Information not available.',
    tags: company.tags,
    questionCount,
    yearsCovered: [...new Set(rounds.map((r) => r.year))].sort((a, b) => b - a),
    history: history.map(shapeHistory),
    rounds: groupRoundsByYear(rounds)
  });
});

const shapeHistory = (h) => ({
  year: h.year,
  // Never invent a number. null renders as "Information not available."
  studentsSelected: h.dataAvailable && typeof h.studentsSelected === 'number' ? h.studentsSelected : null,
  studentsAppeared: h.dataAvailable && typeof h.studentsAppeared === 'number' ? h.studentsAppeared : null,
  roles: h.roles?.length ? h.roles : null,
  ctc: h.ctc || null,
  rounds: h.rounds?.length ? h.rounds : null,
  notes: h.notes || null
});

function groupRoundsByYear(rounds) {
  const byYear = rounds.reduce((acc, r) => {
    (acc[r.year] ||= []).push({
      roundNumber: r.roundNumber,
      roundName: r.roundName,
      roundType: r.roundType,
      description: r.description || 'Information not available.',
      durationMinutes: r.durationMinutes,
      eliminationRound: r.eliminationRound
    });
    return acc;
  }, {});
  return Object.keys(byYear)
    .map(Number)
    .sort((a, b) => b - a)
    .map((year) => ({ year, rounds: byYear[year].sort((a, b) => a.roundNumber - b.roundNumber) }));
}

export const getHistory = asyncHandler(async (req, res) => {
  const company = await findCompany(req.params.id);
  if (!company) throw ApiError.notFound('We do not have a record for that company');
  const history = await PlacementHistory.find({ companyId: company._id })
    .sort({ year: -1 })
    .limit(FIVE_YEARS)
    .lean();
  ok(res, history.map(shapeHistory), { company: company.name, yearsReturned: history.length });
});

export const getRounds = asyncHandler(async (req, res) => {
  const company = await findCompany(req.params.id);
  if (!company) throw ApiError.notFound('We do not have a record for that company');
  const query = { companyId: company._id };
  if (req.query.year) query.year = Number(req.query.year);
  const rounds = await RecruitmentRound.find(query).sort({ year: -1, roundNumber: 1 }).lean();
  ok(res, groupRoundsByYear(rounds), { company: company.name });
});

export { findCompany };
