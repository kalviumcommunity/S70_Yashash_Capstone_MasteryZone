export const CHAPTERS = [
  {
    id: "01_welcome",
    title: "Welcome to Mastery Zone",
    route: "/",
    description: "Platform overview, branding, and launching the interactive experience from the homepage.",
    beats: [
      {
        narration:
          "Welcome to Mastery Zone — your complete platform to learn programming, solve real coding challenges, build portfolio projects, and earn verified certifications.",
        caption: "Welcome to Mastery Zone — learn programming, solve challenges, build projects, and earn verified certifications.",
      },
      {
        narration:
          "Right from the homepage, learners can browse core features, explore structured tracks, or launch this interactive platform tour.",
        caption: "Explore core platform features, structured tracks, or launch the interactive tour from the homepage.",
      },
    ],
  },
  {
    id: "02_auth",
    title: "Account Creation and Login",
    route: "/login",
    description: "Live demonstration of Signup, Forgot Password recovery, and Email/Password Login.",
    beats: [
      {
        narration:
          "Getting started is simple. On the Sign Up page, new learners enter their full name, username, email address such as alex@masteryzone.com, and a secure password.",
        caption: "On Sign Up, new learners enter their name, username, email (alex@masteryzone.com), and password.",
      },
      {
        narration:
          "If you ever forget your password, the Forgot Password page lets you enter your registered email address to receive an instant recovery link.",
        caption: "On Forgot Password, enter your registered email address to receive a password reset link.",
      },
      {
        narration:
          "To sign in, enter your email and password on the Login page and click Log In — taking you straight into your personalized dashboard.",
        caption: "Sign in with your email and password to enter your personalized Mastery Zone dashboard.",
      },
    ],
  },
  {
    id: "03_dashboard",
    title: "User Dashboard",
    route: "/home",
    description: "Personalized learner home with live metrics, recent assessments, streaks, and quick navigation.",
    beats: [
      {
        narration:
          "Inside the User Dashboard, learners see their live learning metrics, daily streaks, and recent assessment performance at a glance.",
        caption: "The User Dashboard displays live learning metrics, daily streaks, and recent assessment performance.",
      },
      {
        narration:
          "From here, one click navigates directly into Coding Practice, Learning Paths, Live Study Rooms, or Certifications.",
        caption: "Navigate in one click to Coding Practice, Learning Paths, Live Study Rooms, or Certifications.",
      },
    ],
  },
  {
    id: "04_courses",
    title: "Courses and Learning Paths",
    route: "/coding?tab=learning_path",
    description: "Structured programming tracks and full-screen interactive concept learning modules.",
    beats: [
      {
        narration:
          "In Courses and Learning Paths, Python, JavaScript, Java, C++, and Data Structures are organized into guided step-by-step modules.",
        caption: "Courses organize Python, JavaScript, Java, C++, and Data Structures into guided modules.",
      },
      {
        narration:
          "Opening a module launches full-screen Concept Learning with structured explanations, syntax examples, and interactive progression.",
        caption: "Full-screen Concept Learning pairs structured explanations with syntax examples and guided progress.",
      },
    ],
  },
  {
    id: "05_practice",
    title: "Coding Practice",
    route: "/coding?tab=challenges",
    description: "In-browser Monaco code editor with multi-language execution and real-time test-case evaluation.",
    beats: [
      {
        narration:
          "Under Coding Practice, learners browse algorithmic challenges across difficulty levels and jump straight into problem solving.",
        caption: "Browse algorithmic challenges across difficulty levels under Coding Practice.",
      },
      {
        narration:
          "Opening a challenge launches the in-browser Monaco code editor with custom input, multi-language support, and automated test-case evaluation.",
        caption: "Solve challenges in the Monaco editor with custom input, multi-language support, and automated test cases.",
      },
    ],
  },
  {
    id: "06_live_groups",
    title: "Study Groups and Live Sessions",
    route: "/live",
    description: "Collaborative study groups and real-time Mastery Zone Live video rooms for peer learning.",
    beats: [
      {
        narration:
          "Collaboration is built right in. Under Study Groups, learners connect with peers working on the same programming tracks.",
        caption: "Under Study Groups, connect with peers learning the same programming tracks.",
      },
      {
        narration:
          "Clicking Live Meet opens Mastery Zone Live, where users host or join real-time video study rooms and review recorded sessions.",
        caption: "Mastery Zone Live lets learners host or join real-time video study rooms and review recordings.",
      },
    ],
  },
  {
    id: "07_projects",
    title: "Real-World Projects",
    route: "/coding?tab=projects",
    description: "Hands-on multi-file project catalog with interactive workspaces, checklists, and automated grading.",
    beats: [
      {
        narration:
          "In Real-World Projects, learners go beyond single exercises with guided portfolio projects across backend, frontend, and algorithms.",
        caption: "Explore guided real-world portfolio projects across backend, frontend, and algorithms.",
      },
      {
        narration:
          "Launching a project opens a multi-file workspace featuring task checklists, live execution, and automated test grading.",
        caption: "Each project workspace includes multi-file editing, task checklists, live execution, and automated grading.",
      },
    ],
  },
  {
    id: "08_certifications",
    title: "Assessments, Proctoring and Certificates",
    route: "/coding?tab=certification",
    description: "Timed proctored credential exams, live security proctoring gate, and verifiable PDF certificates.",
    beats: [
      {
        narration:
          "Under Assessments and Certifications, candidates choose a credential exam combining twenty multiple-choice questions and two coding challenges.",
        caption: "Certification exams combine 20 multiple-choice questions and 2 coding challenges with an 80% cutoff.",
      },
      {
        narration:
          "Before starting, live proctoring verifies your camera, microphone, screen sharing, and fullscreen lock, enforcing a strict five-interruption limit to keep every exam authentic.",
        caption: "Live proctoring verifies camera, microphone, screen share, and fullscreen with a 5-interruption integrity guard.",
      },
      {
        narration:
          "Clearing the eighty percent cutoff issues an official Mastery Zone Certificate with a unique credential ID and instant QR verification.",
        caption: "Passing issues an official Mastery Zone Certificate with a unique ID and instant QR verification.",
      },
    ],
  },
  {
    id: "09_reports_progress",
    title: "Reports and Progress Tracking",
    route: "/progress",
    description: "Real-time assessment scorecards, question-wise breakdowns, activity heatmaps, and profile analytics.",
    beats: [
      {
        narration:
          "Every completed lesson, challenge, and exam syncs in real time to your Progress tracker and Assessment Reports.",
        caption: "Every completed lesson, challenge, and exam syncs in real time to Progress and Assessment Reports.",
      },
      {
        narration:
          "Learners can inspect detailed scorecards on Reports and review their verified achievements and stats on their Profile page.",
        caption: "Review detailed assessment scorecards on Reports and verified achievements on your Profile.",
      },
    ],
  },
  {
    id: "10_support",
    title: "Help and Support",
    route: "/help",
    description: "Dedicated Help Center for raising support tickets, attaching screenshots, and browsing FAQs.",
    beats: [
      {
        narration:
          "Whenever guidance is needed, the Help and Support center lets learners search answers, submit support tickets, and track replies directly inside Mastery Zone.",
        caption: "Use Help and Support to browse FAQs, submit support tickets, and track responses.",
      },
    ],
  },
  {
    id: "11_overview",
    title: "Complete Platform Overview",
    route: "/",
    description: "End-to-end journey from first lesson to verified professional credential on Mastery Zone.",
    beats: [
      {
        narration:
          "From your first concept lesson and coding challenge to live study sessions, real-world projects, and proctored certifications, Mastery Zone gives you everything you need to grow. Click Start Learning to begin.",
        caption: "Mastery Zone gives you everything from first lesson to proctored certification. Click Start Learning to begin.",
      },
    ],
  },
];
