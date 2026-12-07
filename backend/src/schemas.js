"use strict";
/** Request schemas: every form the React app submits is validated against one of these on the server. */
const {
  Form, required, Optional, Length, Email, EqualTo, NumberRange, URL, StrongPassword,
  StringField, PasswordField, TextAreaField, IntegerField, URLField, BooleanField, SelectField,
} = require("./lib/validation");

const EDUCATION_LEVELS = [
  ["", "Select education level"], ["Matriculation / O-Levels", "Matriculation / O-Levels"],
  ["Intermediate / A-Levels", "Intermediate / A-Levels"], ["Diploma", "Diploma"],
  ["Bachelor's (in progress)", "Bachelor's (in progress)"], ["Bachelor's", "Bachelor's"],
  ["Master's", "Master's"], ["PhD", "PhD"], ["Other", "Other"],
];

class RegistrationForm extends Form {
  static fields() {
    return {
      full_name: StringField("Full name", [required(), Length({ min: 2, max: 120 })]),
      email: StringField("Email", [required(), Email(), Length({ max: 255 })]),
      password: PasswordField("Password", [required(), StrongPassword(), Length({ max: 128 })]),
      confirm_password: PasswordField("Confirm password", [required(), EqualTo("password", "Passwords must match.")]),
      accept_terms: BooleanField("I agree to use CareerAI responsibly", [required("You must accept to continue.")]),
    };
  }
}

class LoginForm extends Form {
  static fields() {
    return {
      email: StringField("Email", [required(), Email(), Length({ max: 255 })]),
      password: PasswordField("Password", [required(), Length({ max: 128 })]),
      remember: BooleanField("Remember me"),
    };
  }
}

class ProfileForm extends Form {
  static fields() {
    return {
      full_name: StringField("Full name", [required(), Length({ min: 2, max: 120 })]),
      headline: StringField("Headline", [Optional(), Length({ max: 160 })]),
      phone: StringField("Phone", [Optional(), Length({ max: 30 })]),
      location: StringField("Location", [Optional(), Length({ max: 120 })]),
      bio: TextAreaField("About me", [Optional(), Length({ max: 2000 })]),
      education_level: SelectField("Education level", EDUCATION_LEVELS, [Optional()]),
      institution: StringField("Institution", [Optional(), Length({ max: 160 })]),
      field_of_study: StringField("Field of study", [Optional(), Length({ max: 120 })]),
      graduation_year: IntegerField("Graduation year", [Optional(), NumberRange(1970, 2040)]),
      interests: TextAreaField("Interests", [Optional(), Length({ max: 1000 })]),
      career_goal: StringField("Career goal", [Optional(), Length({ max: 255 })]),
      linkedin_url: URLField("LinkedIn URL", [Optional(), URL(), Length({ max: 255 })]),
      github_url: URLField("GitHub URL", [Optional(), URL(), Length({ max: 255 })]),
    };
  }
}

class ChangePasswordForm extends Form {
  static fields() {
    return {
      current_password: PasswordField("Current password", [required()]),
      new_password: PasswordField("New password", [required(), StrongPassword(), Length({ max: 128 })]),
      confirm_password: PasswordField("Confirm new password", [required(), EqualTo("new_password", "Passwords must match.")]),
    };
  }
}

class AddSkillForm extends Form {
  static fields() {
    return {
      name: StringField("Skill", [required(), Length({ min: 1, max: 80 })]),
      proficiency: SelectField("Level", [["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]]),
    };
  }
}

class ResumeUploadForm extends Form {
  static fields() {
    return {
      target_role: StringField("Target job role (optional)", [Optional(), Length({ max: 120 })]),
    };
  }
}

class InterviewSetupForm extends Form {
  static fields() {
    return {
      job_role: StringField("Job role", [required(), Length({ min: 2, max: 120 })]),
      difficulty: SelectField("Difficulty", [["Easy", "Easy"], ["Medium", "Medium"], ["Hard", "Hard"]]),
      total_questions: SelectField("Number of questions",
        [["3", "3 questions (quick)"], ["5", "5 questions"], ["8", "8 questions (full)"]], [], { default: "5" }),
    };
  }
}

class CareerProfileForm extends Form {
  static fields() {
    return {
      education_level: SelectField("Education level", EDUCATION_LEVELS, [required("Please select your education level.")]),
      field_of_study: StringField("Field of study", [required(), Length({ max: 120 })]),
      institution: StringField("Institution", [Optional(), Length({ max: 160 })]),
      interests: TextAreaField("Interests", [required(), Length({ min: 3, max: 1000 })]),
      career_goal: StringField("Career goal (optional)", [Optional(), Length({ max: 255 })]),
    };
  }
}

class RoadmapForm extends Form {
  static fields() {
    return {
      target_role: StringField("Target role", [required(), Length({ min: 2, max: 120 })]),
      missing_skills: StringField("Skills to learn (comma separated)", [Optional(), Length({ max: 600 })]),
      hours_per_week: SelectField("Study time per week",
        [["5", "~5 hours"], ["10", "~10 hours"], ["15", "~15 hours"], ["20", "20+ hours"]], [], { default: "10" }),
    };
  }
}

class JobForm extends Form {
  static fields() {
    return {
      title: StringField("Job title", [required(), Length({ max: 150 })]),
      company: StringField("Company", [required(), Length({ max: 150 })]),
      location: StringField("Location", [required(), Length({ max: 120 })]),
      job_type: SelectField("Job type", ["Full-time", "Part-time", "Internship", "Contract", "Remote"].map((t) => [t, t])),
      experience_level: SelectField("Experience level", ["Entry", "Junior", "Mid", "Senior"].map((t) => [t, t])),
      salary_range: StringField("Salary range", [Optional(), Length({ max: 80 })]),
      description: TextAreaField("Description", [required(), Length({ max: 5000 })]),
      apply_url: URLField("Application URL", [Optional(), URL(), Length({ max: 500 })]),
      required_skills: StringField("Required skills (comma separated)", [Optional(), Length({ max: 600 })]),
      preferred_skills: StringField("Preferred skills (comma separated)", [Optional(), Length({ max: 600 })]),
      is_sample: BooleanField("Sample / demonstration listing", [], { default: true }),
      is_active: BooleanField("Active (visible to students)", [], { default: true }),
    };
  }
}

class SkillForm extends Form {
  static fields() {
    return {
      name: StringField("Skill name", [required(), Length({ max: 80 })]),
      category: StringField("Category", [required(), Length({ max: 60 })]),
    };
  }
}

class RenameCategoryForm extends Form {
  static fields() {
    return {
      old_category: SelectField("Category", []),
      new_category: StringField("New name", [required(), Length({ max: 60 })]),
    };
  }
}


module.exports = {
  EDUCATION_LEVELS, RegistrationForm, LoginForm, ProfileForm, ChangePasswordForm, AddSkillForm, ResumeUploadForm,
  InterviewSetupForm, CareerProfileForm, RoadmapForm, JobForm, SkillForm, RenameCategoryForm,
};
