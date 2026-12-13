const mongoose = require("mongoose");

const projectSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  label: { type: String, trim: true, maxlength: 80, default: "Project" },
  description: { type: String, required: true, trim: true, maxlength: 1200 },
  imageUrl: { type: String, trim: true, maxlength: 1_230_000, default: "" },
  projectUrl: { type: String, trim: true, maxlength: 1000, default: "" },
  published: { type: Boolean, default: true, index: true },
  sortOrder: { type: Number, default: 0, index: true },
}, { timestamps: true, versionKey: false });

projectSchema.index({ published: 1, sortOrder: 1, createdAt: -1 });

module.exports = mongoose.models.Project || mongoose.model("Project", projectSchema);
