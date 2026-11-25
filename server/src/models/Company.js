import mongoose from 'mongoose';

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    slug: { type: String, required: true, unique: true, lowercase: true, index: true },
    logo: { type: String, default: '' },
    description: { type: String, default: '' },
    website: { type: String, default: '' },
    industry: { type: String, default: '' },
    headquarters: { type: String, default: '' },
    tags: [{ type: String }]
  },
  { timestamps: true }
);

companySchema.index({ name: 'text', description: 'text', industry: 'text' });

export default mongoose.model('Company', companySchema);
