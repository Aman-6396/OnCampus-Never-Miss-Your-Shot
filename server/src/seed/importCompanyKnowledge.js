import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import Company from '../models/Company.js';
import PlacementHistory from '../models/PlacementHistory.js';
import RecruitmentRound from '../models/RecruitmentRound.js';
import Question from '../models/Question.js';
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const at = (daysFromNow, hh, mm = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hh, mm, 0, 0);
  return d;
};

const COMPANIES = [
  {
    name: 'Infosys',
    industry: 'IT services and consulting',
    headquarters: 'Bengaluru, India',
    website: 'https://www.infosys.com',
    description:
      'A global technology services and consulting firm. On campus it typically recruits for engineering and systems-engineer roles through a standardised aptitude and technical process.',
    tags: ['Service based', 'Mass recruiter']
  },
  {
    name: 'RSM',
    industry: 'Audit, tax and consulting',
    headquarters: 'Information not available.',
    website: '',
    description:
      'A professional services network hiring for technology-enabled audit, tax and consulting delivery roles.',
    tags: ['Consulting']
  },
  {
    name: 'Consultadd',
    industry: 'IT staffing and training',
    headquarters: 'Information not available.',
    website: '',
    description:
      'Recruits graduates into a train-and-deploy model for client-facing software engineering roles.',
    tags: ['Training and deployment']
  },
  {
    name: 'Optimus',
    industry: 'Information technology',
    headquarters: 'Information not available.',
    website: '',
    description: 'Information not available.',
    tags: []
  },
  {
    name: 'Juspay',
    industry: 'Payments technology',
    headquarters: 'Bengaluru, India',
    website: 'https://juspay.in',
    description:
      'Builds payments infrastructure for merchants and banks. Its campus process leans heavily on problem solving and systems thinking rather than framework familiarity.',
    tags: ['Product based', 'High bar']
  },
  {
    name: 'JTG',
    industry: 'Information technology',
    headquarters: 'Information not available.',
    website: '',
    description: 'Information not available.',
    tags: []
  },
  {
    name: 'AIHIFusion',
    industry: 'Artificial intelligence',
    headquarters: 'Information not available.',
    website: '',
    description: 'Information not available.',
    tags: []
  }
];

// roundType must match the RecruitmentRound enum.
const PROCESS = {
  Infosys: {
    2025: [
      ['Aptitude and reasoning', 'Aptitude', 'Quantitative, logical and verbal sections, sectionally timed.'],
      ['Technical assessment', 'Technical Assessment', 'Programming problems plus fundamentals across DBMS, OS and networks.'],
      ['Technical interview', 'Technical Interview', 'Projects, core subjects and one or two coding discussions.'],
      ['HR interview', 'HR Interview', 'Relocation, role fit and background discussion.'],
      ['Final selection', 'Final Selection', 'Offer roll-out by the placement cell.']
    ],
    2023: [
      ['Online assessment', 'Assessment', 'Combined aptitude and programming paper.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['HR interview', 'HR Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  },
  Juspay: {
    2025: [
      ['Coding round', 'Assessment', 'Timed problem set emphasising correctness and edge cases.'],
      ['Technical interview I', 'Technical Interview', 'Live problem solving and reasoning about the approach.'],
      ['Technical interview II', 'Technical Interview', 'Systems and design discussion.'],
      ['Culture and fit discussion', 'HR Interview', 'Motivation, ownership and working style.'],
      ['Final selection', 'Final Selection', 'Offer discussion.']
    ],
    2024: [
      ['Coding round', 'Assessment', 'Information not available.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  },
  Consultadd: {
    2025: [
      ['Aptitude test', 'Aptitude', 'Quantitative and logical reasoning.'],
      ['Technical assessment', 'Technical Assessment', 'Programming and core fundamentals.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['HR interview', 'HR Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  },
  RSM: {
    2024: [
      ['Online assessment', 'Assessment', 'Aptitude with a business-reasoning section.'],
      ['Group discussion', 'Group Discussion', 'Case-style discussion in small groups.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['HR interview', 'HR Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  }
};

const QUESTIONS = {
  Infosys: [
    [2025, 'DSA', 'Technical assessment', 'Reverse the words of a sentence in place without using extra arrays.', 'Medium', ['strings', 'two pointers']],
    [2025, 'DSA', 'Technical assessment', 'Find the second largest element in an unsorted array in a single pass.', 'Easy', ['arrays']],
    [2025, 'Aptitude', 'Aptitude and reasoning', 'Two pipes fill a tank in 12 and 18 minutes respectively. How long together?', 'Easy', ['time and work']],
    [2025, 'Aptitude', 'Aptitude and reasoning', 'A series: 3, 7, 16, 35, 74, ? Identify the next term.', 'Medium', ['series']],
    [2025, 'DBMS', 'Technical interview', 'Explain normalisation up to BCNF with an example of a table that violates 3NF.', 'Medium', ['normalisation']],
    [2025, 'DBMS', 'Technical interview', 'Difference between a clustered and a non-clustered index, and when each helps.', 'Medium', ['indexing']],
    [2025, 'OOP', 'Technical interview', 'Why does Java not support multiple inheritance of classes, and how do interfaces work around it?', 'Easy', ['inheritance']],
    [2025, 'CN', 'Technical interview', 'Walk through what happens between typing a URL and the page rendering.', 'Medium', ['http', 'dns']],
    [2025, 'Interview', 'HR interview', 'Are you willing to relocate, and how have you handled an unfamiliar environment before?', null, ['behavioural']],
    [2023, 'DSA', 'Online assessment', 'Check whether a given string is a palindrome ignoring non-alphanumeric characters.', 'Easy', ['strings']],
    [2023, 'Aptitude', 'Online assessment', 'A train crosses a 200 m platform in 20 s and a pole in 12 s. Find its length.', 'Medium', ['speed distance time']],
    [2023, 'Interview', 'HR interview', 'Describe a project you built and the part of it you would redo today.', null, ['projects']]
  ],
  Juspay: [
    [2025, 'DSA', 'Coding round', 'Given a stream of transactions, design a structure returning the median in logarithmic time.', 'Hard', ['heaps', 'design']],
    [2025, 'DSA', 'Coding round', 'Detect a cycle in a directed graph and return one cycle if present.', 'Medium', ['graphs', 'dfs']],
    [2025, 'DSA', 'Technical interview I', 'Design a rate limiter allowing N requests per sliding window per user.', 'Hard', ['sliding window', 'design']],
    [2025, 'OOP', 'Technical interview II', 'Model a payment retry pipeline. Which behaviours belong to the interface and which to implementations?', 'Medium', ['design']],
    [2025, 'CN', 'Technical interview II', 'Why would a payment callback be received twice, and how do you make the handler idempotent?', 'Hard', ['idempotency', 'http']],
    [2025, 'Interview', 'Culture and fit discussion', 'Tell us about a bug you chased for longer than you expected. What did you learn?', null, ['behavioural']],
    [2024, 'DSA', 'Coding round', 'Merge k sorted lists and state the complexity of your approach.', 'Medium', ['heaps', 'linked list']],
    [2024, 'DBMS', 'Technical interview', 'How would you keep a ledger table consistent under concurrent writes?', 'Hard', ['transactions', 'isolation']]
  ],
  Consultadd: [
    [2025, 'Aptitude', 'Aptitude test', 'If the compound interest on a sum for two years is 1050 and simple interest is 1000, find the rate.', 'Medium', ['interest']],
    [2025, 'DSA', 'Technical assessment', 'Remove duplicates from a sorted linked list.', 'Easy', ['linked list']],
    [2025, 'OOP', 'Technical interview', 'Explain method overloading versus overriding with a compiled example.', 'Easy', ['polymorphism']],
    [2025, 'DBMS', 'Technical assessment', 'Write a query returning the second highest salary per department.', 'Medium', ['sql', 'window functions']],
    [2025, 'Interview', 'HR interview', 'How do you feel about a training bond and a long deployment cycle?', null, ['behavioural']]
  ],
  RSM: [
    [2024, 'Aptitude', 'Online assessment', 'Interpret a revenue table and compute year-on-year growth for the flagged segment.', 'Medium', ['data interpretation']],
    [2024, 'Other', 'Group discussion', 'Should automation in audit reduce entry-level hiring? Argue either side.', null, ['group discussion']],
    [2024, 'DBMS', 'Technical interview', 'What is a foreign key constraint and how does cascade delete behave?', 'Easy', ['constraints']],
    [2024, 'Interview', 'HR interview', 'Why consulting rather than a core engineering role?', null, ['behavioural']]
  ],
  Optimus: [
    [2024, 'DSA', 'Information not available.', 'Implement binary search and state where it breaks on rotated arrays.', 'Easy', ['searching']],
    [2024, 'Aptitude', 'Information not available.', 'Find the probability of drawing two aces from a standard deck without replacement.', 'Medium', ['probability']]
  ],
  JTG: [
    [2023, 'OOP', 'Information not available.', 'What is encapsulation and how does it differ from abstraction in practice?', 'Easy', ['fundamentals']],
    [2023, 'CN', 'Information not available.', 'Compare TCP and UDP and give one use case that genuinely needs UDP.', 'Easy', ['transport layer']]
  ],
  AIHIFusion: [
    [2025, 'Other', 'Information not available.', 'Explain overfitting and two ways you have actually reduced it in a project.', 'Medium', ['machine learning']],
    [2025, 'DSA', 'Information not available.', 'Given embeddings, find the k nearest neighbours efficiently for repeated queries.', 'Hard', ['search', 'ml']]
  ]
};

// Years each company is recorded as having visited. studentsSelected stays null
// unless the number is verified â€” see seed policy above.
const HISTORY = {
  Infosys: [2025, 2024, 2023, 2022, 2021],
  Juspay: [2025, 2024, 2023],
  Consultadd: [2025, 2024, 2023],
  RSM: [2024, 2023],
  Optimus: [2024],
  JTG: [2023, 2022],
  AIHIFusion: [2025]
};

async function run() {
  await connectDB(process.env.MONGO_URI);
  const byName = {};
  let insertedCompanies = 0;
  let renamedCompanies = 0;
  let insertedHistory = 0;
  let insertedRounds = 0;
  let insertedQuestions = 0;

  for (const item of COMPANIES) {
    const companySlug = slug(item.name);
    const alias = item.name === 'AIHIFusion' ? 'Aihusion' : null;
    const matches = await Company.find({
      $or: [
        { name: item.name },
        { slug: companySlug },
        ...(alias ? [{ name: alias }, { slug: 'aihusion' }] : [])
      ]
    });
    if (matches.length > 1) {
      throw new Error(`Multiple company records match ${item.name}; stopping to avoid merging or deleting records.`);
    }

    let company = matches[0];
    if (company) {
      if (alias && company.name === alias) {
        company.name = item.name;
        company.slug = companySlug;
        await company.save();
        renamedCompanies += 1;
      }
    } else {
      company = await Company.create({
        ...item,
        slug: companySlug,
        // Reuse the existing Aihusion logo asset until a matching AIHIFusion logo is added.
        logo: item.name === 'AIHIFusion' ? '/logos/aihusion.svg' : `/logos/${companySlug}.svg`
      });
      insertedCompanies += 1;
    }
    byName[item.name] = company;
  }

  for (const [name, years] of Object.entries(HISTORY)) {
    const company = byName[name];
    for (const year of years) {
      const rounds = (PROCESS[name]?.[year] || []).map((round) => round[0]);
      const result = await PlacementHistory.updateOne(
        { companyId: company._id, year },
        { $setOnInsert: {
          companyId: company._id,
          year,
          studentsSelected: null,
          studentsAppeared: null,
          dataAvailable: false,
          rounds,
          notes: 'Selection count not published by the placement cell for this year.'
        } },
        { upsert: true }
      );
      if (result.upsertedCount) insertedHistory += 1;
    }
  }

  for (const [name, years] of Object.entries(PROCESS)) {
    const company = byName[name];
    for (const [yearText, rounds] of Object.entries(years)) {
      const year = Number(yearText);
      for (let i = 0; i < rounds.length; i += 1) {
        const [roundName, roundType, description] = rounds[i];
        const result = await RecruitmentRound.updateOne(
          { companyId: company._id, year, roundNumber: i + 1 },
          { $setOnInsert: {
            companyId: company._id,
            year,
            roundNumber: i + 1,
            roundName,
            roundType,
            description,
            eliminationRound: roundType !== 'Final Selection'
          } },
          { upsert: true }
        );
        if (result.upsertedCount) insertedRounds += 1;
      }
    }
  }

  for (const [name, rows] of Object.entries(QUESTIONS)) {
    const company = byName[name];
    for (const [year, category, round, question, difficulty, topics] of rows) {
      const result = await Question.updateOne(
        { companyId: company._id, year, question },
        { $setOnInsert: {
          companyId: company._id,
          year,
          category,
          round,
          question,
          difficulty: difficulty || 'Unknown',
          topics,
          source: 'Student submission',
          verified: true
        } },
        { upsert: true }
      );
      if (result.upsertedCount) insertedQuestions += 1;
    }
  }

  console.log(JSON.stringify({
    insertedCompanies,
    renamedCompanies,
    insertedHistory,
    insertedRounds,
    insertedQuestions,
    companyNames: Object.keys(byName)
  }, null, 2));
}

run()
  .catch((error) => {
    console.error('[company knowledge import] failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
