import React, { useEffect, useState } from "react";
import { Routes, Route, Link, Navigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight, ArrowRight, Menu, X, CalendarDays, MapPin, Users, Laptop,
  Sparkles, BrainCircuit, GraduationCap, ChevronDown, CheckCircle2, ShieldCheck, Gift, Award, BadgeCheck,
  Lightbulb, Rocket, ClipboardList, Mail, Phone, UploadCloud, LockKeyhole, Clock3
} from "lucide-react";
import { themes, activities, criteria, timeline } from "./data";
import { AdminDashboard, AdminLogin } from "./AdminDashboard.jsx";

const iconMap = { BrainCircuit, Sparkles, GraduationCap, Lightbulb };
const fadeUp = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: { duration: .55 } } };

function Brand({ light = false }) {
  return <Link to="/" className={`brand ${light ? "brand-light" : ""}`} aria-label="SSVGI AI Young Innovators home">
    <img className="brand-mark" src="/ssvgi-logo.jpeg" alt="SSVGI logo"/>
    <span className="brand-copy"><b>SHRI SIDDHI VINAYAK<br/>GROUP OF INSTITUTIONS</b><small>AI YOUNG INNOVATORS | SCHOOL CATEGORY 2027</small></span>
  </Link>;
}

function Header() {
  const [open, setOpen] = useState(false);
  const links = [["About", "#about"], ["Focus areas", "#themes"], ["Timeline", "#timeline"], ["Evaluation", "#evaluation"], ["FAQ", "#faq"]];
  return <>
    <header className="header">
      <div className="container nav-wrap">
        <Brand/>
        <nav id="primary-navigation" className={open ? "nav-links nav-open" : "nav-links"}>
          {links.map(([label, href]) => <a key={label} href={href} onClick={() => setOpen(false)}>{label}</a>)}
          <Link className="nav-mobile-cta" to="/register" onClick={() => setOpen(false)}>Register now <ArrowUpRight size={16}/></Link>
          <Link className="nav-mobile-cta admin-mobile-cta" to="/admin/login" onClick={() => setOpen(false)}>Admin login <LockKeyhole size={15}/></Link>
        </nav>
        <div className="nav-actions">
          <Link to="/admin/login" className="btn btn-outline btn-small admin-login-nav">Admin login</Link>
          <Link to="/register" className="btn btn-primary btn-small">Register now <ArrowUpRight size={16}/></Link>
          <button className="menu-toggle" onClick={() => setOpen(!open)} aria-label={open ? "Close navigation menu" : "Open navigation menu"} aria-expanded={open} aria-controls="primary-navigation">{open ? <X/> : <Menu/>}</button>
        </div>
      </div>
    </header>
    <section className="event-banner" aria-label="AI Innovation and Hackathon 2027 banner">
      <div className="container event-banner-inner">
        <img className="event-banner-poster" src="/ai-innovation-hackathon-banner.jpeg" alt="AI Innovation and Hackathon 2027 event artwork"/>
        <div className="event-banner-copy">
          <span className="section-kicker">AI YOUNG INNOVATORS | SCHOOL CATEGORY</span>
          <h2>AI Innovation &amp; Hackathon 2027</h2>
          <p>For Class 11th and 12th students | 28 January 2027</p>
          <p className="event-address">SSVGI, 10th Km Bareilly-Nainital Road, near Dohna Railway Station, Bareilly, Uttar Pradesh</p>
          <small>No programming knowledge required. Teams of 2 to 3 students.</small>
        </div>
      </div>
    </section>
  </>;
}

function PublishedUpdates() {
  const [items, setItems] = useState([]);
  const [winners, setWinners] = useState([]);
  useEffect(() => { fetch("/api/announcements").then(response => response.ok ? response.json() : []).then(setItems).catch(() => {}); }, []);
  useEffect(() => { fetch("/api/results/published").then(response => response.ok ? response.json() : []).then(setWinners).catch(() => {}); }, []);
  if (!items.length && !winners.length) return null;
  return <section className="published-updates"><div className="container">{items.length > 0 && <><span className="section-kicker">ORGANISER UPDATES</span>{items.map(item => <article key={item.id}><b>{item.title}</b><p>{item.body}</p></article>)}</>}{winners.length > 0 && <div className="public-winners"><span className="section-kicker">PUBLISHED RESULTS</span>{winners.map((winner, index) => <article key={`${winner.awardTitle}-${index}`}><b>{winner.ranking}: {winner.awardTitle}</b><p>{winner.teamName} — {winner.projectTitle} · {winner.category}</p></article>)}</div>}</div></section>;
}

function Hero() {
  return <section className="hero">
    <div className="hero-grid"></div>
    <div className="container hero-inner">
      <motion.div className="hero-copy" initial="hidden" animate="show" variants={fadeUp}>
        <div className="eyebrow"><span className="live-dot"></span> A SCHOOL INNOVATION PROGRAM BY SSVGI, BAREILLY</div>
        <h1>Think. Create.<br/><span>Innovate.</span></h1>
        <p className="hero-lead">AI Innovation & Hackathon 2027 | AI Young Innovators</p>
        <p className="hero-desc">A beginner-friendly AI experience for Class 11th and 12th students. Explore no-code tools, turn everyday problems into ideas, and present what you create. No programming knowledge required.</p>
        <div className="hero-buttons"><Link to="/register" className="btn btn-primary">Register your team <ArrowUpRight size={18}/></Link><a href="#about" className="btn btn-outline">Explore challenge <ArrowRight size={17}/></a></div>
        <div className="hero-meta"><span><CalendarDays size={16}/> 28 January 2027</span><span><MapPin size={16}/> Bareilly, Uttar Pradesh</span></div>
      </motion.div>
      <motion.div className="hero-art" initial={{opacity:0, scale:.96}} animate={{opacity:1,scale:1}} transition={{duration:.8}}>
        <img className="hero-campus-image" src="/ssvgi-campus-about.png" alt="Shri Siddhi Vinayak Group of Institutions campus"/>
        <div className="hero-photo-caption">SSVGI CAMPUS <span>BAREILLY, UTTAR PRADESH</span></div>
      </motion.div>
    </div>
    <div className="container hero-bottom"><span>CLASS 11TH & 12TH</span><span className="hero-line"></span><span>THINK | CREATE | INNOVATE</span></div>
  </section>;
}

function QuickFacts() {
  const facts = [
    [CalendarDays, "28 JAN 2027", "In-person hackathon"],
    [Users, "2 to 3 STUDENTS", "Per team"],
    [Laptop, "1+ LAPTOP", "Bring a charger"],
    [Sparkles, "₹0", "No registration fee"]
  ];
  return <section className="facts-section"><div className="container facts-grid">{facts.map(([Icon, value, label]) => <div className="fact" key={label}><span className="fact-icon"><Icon size={21}/></span><div><b>{value}</b><small>{label}</small></div></div>)}</div></section>;
}

function PrizesSection() {
  const prizes = [
    { place: "1st Prize", product: "MacBook", image: "/prize-mac.jpg", alt: "MacBook laptop" },
    { place: "2nd Prize", product: "Laptop", image: "/prize-laptop.jpg", alt: "Lenovo laptop" },
    { place: "3rd Prize", product: "Headphones", image: "/prize-headphones.jpg", alt: "Headphones" }
  ];
  return <section className="prizes-section" id="prizes">
    <div className="container">
      <SectionHeading kicker="PRIZES & REWARDS" title={<>Big ideas deserve <span>big rewards.</span></>} text="Celebrate the curiosity, creativity, and effort behind every great idea." centered/>
      <div className="prize-grid">
        {prizes.map(prize => <article className="prize-card" key={prize.place} aria-label={`${prize.place}: ${prize.product}`}>
          <div className="prize-card-heading"><span className="prize-place"><Award size={15} aria-hidden="true"/>{prize.place}</span></div>
          <div className={`prize-visual ${prize.product === "MacBook" ? "prize-visual-mac" : ""}`}><img src={prize.image} alt={prize.alt} loading="lazy" decoding="async"/></div>
          <div className="prize-card-copy"><h3>{prize.product}</h3></div>
        </article>)}
      </div>
      <div className="prize-extras">
        <article className="prize-extra reward-extra"><span className="prize-extra-icon"><Gift size={23} aria-hidden="true"/></span><div><span className="prize-extra-kicker">MORE TO CELEBRATE</span><h3>Surprise Rewards for Top 10 Performing Teams</h3><p>Extra recognition for the teams whose ideas and effort stand out.</p></div></article>
        <article className="prize-extra certificate-extra"><span className="prize-extra-icon"><BadgeCheck size={23} aria-hidden="true"/></span><div><span className="prize-extra-kicker">EVERY TEAM MEMBER</span><h3>Certificate of Participation</h3><p>Every team member will receive a certificate for taking part in the challenge.</p></div></article>
      </div>
    </div>
  </section>;
}
function PhotoGallery() {
  const photos = [
    { src: "/hackathon-ai-workshop.jpg", alt: "Students collaborating around laptops at a hackathon", caption: "Ideas in action" },
    { src: "/hackathon-team-collaboration.jpg", alt: "A student team discussing their project during a hackathon", caption: "Building together" },
    { src: "/hackathon-students.jpg", alt: "Students working on laptops in a collaborative innovation space", caption: "Made by curious minds" }
  ];

  return <section className="photo-section">
    <div className="container">
      <SectionHeading kicker="THE HACKATHON SPIRIT" title={<>Think together. <span>Build what's next.</span></>} text="A glimpse of the teamwork and hands-on creativity that make hackathons special." centered/>
      <div className="photo-grid">
        {photos.map(photo => <figure className="photo-card" key={photo.src}>
          <img src={photo.src} alt={photo.alt} loading="lazy"/>
          <figcaption>{photo.caption}</figcaption>
        </figure>)}
      </div>
    </div>
  </section>;
}

function SectionHeading({ kicker, title, text, centered = false }) {
  return <div className={`section-heading ${centered ? "center" : ""}`}><span className="section-kicker">{kicker}</span><h2>{title}</h2>{text && <p>{text}</p>}</div>;
}

function About() {
  return <section className="section about-section" id="about"><div className="container about-grid">
    <motion.div initial="hidden" whileInView="show" viewport={{once:true}} variants={fadeUp}>
      <SectionHeading kicker="THE CHALLENGE" title={<>A place where <span>ideas become impact.</span></>} />
      <p className="body-copy">AI Young Innovators is the School Category of AI Innovation & Hackathon 2027, organised by the CSE Department at Shri Siddhi Vinayak Group of Institutions, Bareilly. It is for students currently studying in Class 11th or 12th.</p>
      <p className="body-copy">Teams explore practical AI through image recognition, chatbots, creative challenges, and idea presentations. Beginner-friendly and no-code tools make it possible to participate without programming experience.</p>
      <div className="about-points"><span><CheckCircle2/> Class 11th & 12th students</span><span><CheckCircle2/> Beginner-friendly AI tools</span><span><CheckCircle2/> Teams of 2 to 3</span></div>
    </motion.div>
    <div className="about-visual">
      <img className="about-campus-image" src="/ssvgi-campus-hero.webp" alt="Shri Siddhi Vinayak Group of Institutions campus entrance"/>
      <div className="about-photo-caption"><span>OUR CAMPUS</span><b>Shri Siddhi Vinayak Group of Institutions</b><small>Bareilly, Uttar Pradesh</small></div>
    </div>
  </div></section>;
}

function Themes() {
  const [active, setActive] = useState(null);
  return <section className="section themes-section" id="themes"><div className="container">
    <SectionHeading kicker="SCHOOL CATEGORY FOCUS AREAS" title={<>Four ways to <span>explore AI.</span></>} text="Choose an area, find a useful problem, and shape an AI idea that your team can explain and demonstrate." centered/>
    <div className="theme-grid">{themes.map((t, i) => { const Icon = iconMap[t.icon]; return <motion.button whileHover={{y:-5}} className={`theme-card ${active===t.id?"theme-active":""}`} key={t.id} onClick={() => setActive(active===t.id?null:t.id)}>
      <div className="theme-card-top"><span className="theme-icon"><Icon size={23}/></span><span className="theme-no">{t.no} / 04</span></div><h3>{t.title}</h3><p>{t.desc}</p><span className="theme-more">{active===t.id?"Hide examples":"Explore examples"} <ArrowUpRight size={15}/></span>
      <AnimatePresence>{active===t.id && <motion.div className="problem-list" initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}}><b>Ideas to explore</b>{t.problems.map((p,j)=><span key={j}><i>{j+1}</i>{p}</span>)}</motion.div>}</AnimatePresence>
    </motion.button>})}</div>
    <p className="theme-note"><ShieldCheck size={16}/> AI tools may be used, but each team must understand and explain its own work. Protect personal data and credit third-party tools and assets.</p>
  </div></section>;
}

function Timeline() {
  return <section className="section timeline-section" id="timeline"><div className="container">
    <SectionHeading kicker="SAVE THE DATES" title={<>Your journey, <span>step by step.</span></>} text="Keep track of the key milestones for the challenge."/>
    <div className="timeline">{timeline.map(([date,title,desc],i)=><div className="timeline-item" key={date}><div className="timeline-marker">{String(i+1).padStart(2,"0")}</div><div className="timeline-date">{date}</div><div className="timeline-content"><h3>{title}</h3><p>{desc}</p></div></div>)}</div>
    <div className="timeline-foot"><Clock3 size={17}/> Offline Pre-Final and Grand Finale rounds take place at SSVGI Campus on 28 January 2027.</div>
  </div></section>;
}

function Process() {
  const steps = [[ClipboardList,"01","Online registration","Choose an activity and submit your idea with a PPT by 15 January."],[Lightbulb,"02","Idea screening","The organising team reviews submissions; about 40-50 teams are shortlisted."],[Laptop,"03","Offline Pre-Final","Shortlisted teams demonstrate their project at SSVGI. Judges select the Top 10."],[ShieldCheck,"04","Grand Finale","The Top 10 present their project and PPT to the jury."],[Rocket,"05","Winners","The jury recognises the Top 3 or Top 5 teams."]];
  return <section className="section process-section"><div className="container"><SectionHeading kicker="HOW IT WORKS" title={<>From first thought to <span>final pitch.</span></>} centered/><div className="process-grid">{steps.map(([Icon,no,title,desc])=><div className="process-step" key={no}><div className="process-icon"><Icon size={23}/><span>{no}</span></div><h3>{title}</h3><p>{desc}</p></div>)}</div></div></section>;
}

function Evaluation() {
  return <section className="section evaluation-section" id="evaluation"><div className="container"><div className="evaluation-head"><SectionHeading kicker="WHAT MATTERS" title={<>Ideas with purpose. <span>Solutions with substance.</span></>} text="Each of the five evaluation areas carries 20 marks."/><div className="evaluation-stamp"><ShieldCheck size={31}/><span>100<br/>MARKS</span></div></div><div className="criteria-grid">{criteria.map(([no,title,desc])=><div className="criteria-card" key={no}><span>{no} / 20</span><h3>{title}</h3><p>{desc}</p></div>)}</div></div></section>;
}

const faqs = [
  ["Who can participate?","Students currently studying in Class 11th or Class 12th can participate in the AI Young Innovators School Category."],
  ["Do we need programming experience?","No. Programming knowledge is not required. The activities are beginner-friendly and include no-code AI tools."],
  ["What is the team size?","Each team must have 2 to 3 students, all currently in Class 11th or Class 12th."],
  ["Is registration free?","Yes. Registration and participation are completely free of cost."],
  ["What should we submit?","Choose one activity and submit your idea and PPT with your team registration by 15 January 2027."],
  ["Which activities can we choose?","AI Image Recognition, AI Chatbot, AI Poster & Creative, or AI Idea Presentation."],
  ["How does selection work?","Ideas and PPTs are screened first. About 40–50 teams are invited to the offline Pre-Final; judges then select the Top 10 for the Grand Finale."],
  ["When will shortlisted teams hear back?","The organising committee will contact selected teams by 20 January 2027 using the contact details in their registration."],
  ["What should participants bring?","Bring a laptop and charger (at least one per team), a valid school ID, and any materials needed for your project."],
  ["Are travel and accommodation provided?","No. Travel and accommodation expenses are not covered by the organisers. Participants should make their own arrangements."],
  ["Can we use AI tools?","Yes. You may use AI and no-code tools, but your team must understand and explain the work. Credit third-party tools, datasets, and images. Do not upload sensitive personal information or create harmful, misleading, discriminatory, or unsafe outputs."]
];

function FAQ() {
  const [open,setOpen] = useState(0);
  return <section className="section faq-section" id="faq"><div className="container faq-grid"><div><SectionHeading kicker="NEED TO KNOW" title={<>Questions? <span>Answered.</span></>} text="A few useful details before you register."/><Link to="/register" className="text-link">Ready to register? Start here <ArrowUpRight size={16}/></Link></div><div className="faq-list">{faqs.map(([q,a],i)=><div className={`faq-item ${open===i?"faq-open":""}`} key={q}><button onClick={()=>setOpen(open===i?-1:i)}><span>{q}</span><ChevronDown size={19}/></button><AnimatePresence>{open===i&&<motion.p initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}}>{a}</motion.p>}</AnimatePresence></div>)}</div></div></section>;
}

function CTA() {
  return <section className="cta-section"><div className="container cta-inner"><div className="cta-spark"><Sparkles size={27}/></div><div><span className="section-kicker">AI YOUNG INNOVATORS · SCHOOL CATEGORY</span><h2>Think. Create.<br/><em>Innovate.</em></h2><p>For Class 11th and 12th teams. Submit your idea and PPT by 15 January 2027.</p></div><Link to="/register" className="btn btn-yellow">Register your team <ArrowUpRight size={18}/></Link><div className="cta-watermark">AI</div></div></section>;
}

function Footer() {
  return <footer className="footer"><div className="container footer-main"><div><Brand light/><p>AI Young Innovators, the School Category of AI Innovation & Hackathon 2027, organised by the CSE Department at SSVGI, Bareilly.</p></div><div className="footer-col"><b>EXPLORE</b><a href="#about">About</a><a href="#themes">Focus areas</a><a href="#timeline">Timeline</a><a href="#faq">FAQs</a></div><div className="footer-col"><b>PARTICIPATE</b><Link to="/register">Register your team</Link><Link to="/admin/login">Organiser login</Link><span>28 January 2027</span></div><div className="footer-col contact-col"><b>CONTACT SSVGI</b><a href="tel:+917599471144"><Phone size={15}/> +91 75994 71144</a><a href="mailto:ssvgidigital@gmail.com"><Mail size={15}/> ssvgidigital@gmail.com</a><a className="contact-address" href="https://www.google.com/maps/search/?api=1&query=10th%20Km%20Bareilly-Nainital%20Road%20Near%20Dohna%20Railway%20Station%20Bareilly%20Uttar%20Pradesh" target="_blank" rel="noreferrer"><MapPin size={15}/><span>10th Km, Bareilly-Nainital Road, Near Dohna Railway Station, Bareilly, Uttar Pradesh</span></a></div></div><div className="container footer-bottom"><span className="footer-credit"><strong>Designed &amp; Developed by Anurag Verma</strong><small>Pre-Final Year B.Tech CSE Student | SSVGI</small></span><span>Organised by the CSE Department, Shri Siddhi Vinayak Group of Institutions</span></div></footer>;
}

function Home() {
  useEffect(()=>{ if(location.hash){setTimeout(()=>document.querySelector(location.hash)?.scrollIntoView({behavior:"smooth"}),150)} },[]);
  return <><Header/><main><Hero/><PublishedUpdates/><QuickFacts/><PrizesSection/><PhotoGallery/><About/><Themes/><Timeline/><Process/><Evaluation/><FAQ/><CTA/></main><Footer/></>;
}

function Register() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({
    leaderName: "", leaderEmail: "", leaderPhone: "", leaderClass: "",
    institution: "", institutionType: "School", teamName: "",
    members: [{ name: "", email: "", studentClass: "" }],
    theme: "", activity: "", projectTitle: "", problemStatement: "",
    solution: "", declaration: false
  });
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const updateMember = (index, key, value) => set("members", form.members.map((member, i) => i === index ? { ...member, [key]: value } : member));
  const addMember = () => form.members.length < 2 && set("members", [...form.members, { name: "", email: "", studentClass: "" }]);
  const removeMember = index => form.members.length > 1 && set("members", form.members.filter((_, i) => i !== index));
  const validClass = value => value === "11" || value === "12";
  const validate = () => {
    if (!form.leaderName.trim() || !form.leaderEmail.trim() || !form.leaderPhone.trim() || !form.institution.trim() || !form.teamName.trim() || !validClass(form.leaderClass)) return "Please complete the required team, school, and Class 11th/12th details.";
    if (form.members.length < 1 || form.members.length > 2 || form.members.some(member => !member.name.trim() || !validClass(member.studentClass))) return "Add 1 or 2 team members and select Class 11th or 12th for each student.";
    if (!form.theme || !form.activity || !form.projectTitle.trim() || !form.problemStatement.trim() || !form.solution.trim() || !file) return "Complete the idea details and upload your PPT or PDF presentation.";
    if (!form.declaration) return "Please accept the originality and responsible AI declaration.";
    return "";
  };
  const submit = async event => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) { setError(validationError); return; }
    setBusy(true);
    setError("");
    try {
      const payload = new FormData();
      Object.entries(form).forEach(([key, value]) => {
        if (key === "members") payload.append("members", JSON.stringify(value));
        else if (key !== "declaration") payload.append(key, String(value));
      });
      payload.append("proposal", file);
      const response = await fetch("/api/registrations", { method: "POST", body: payload });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Registration could not be submitted.");
      setSuccess(`Your registration has been submitted. The organising committee will contact shortlisted teams by 20 January 2027. Reference: ${result.id}.`);
    } catch (submissionError) {
      setError(submissionError.message || "Registration could not be submitted.");
    } finally {
      setBusy(false);
    }
  };
  if (success) return <div className="form-page"><div className="form-shell success-shell"><div className="success-icon"><CheckCircle2 size={42}/></div><span className="section-kicker">SUBMISSION RECEIVED</span><h1>You're on your way.</h1><p>{success}</p><Link to="/" className="btn btn-primary">Back to homepage <ArrowRight size={17}/></Link></div></div>;
  return <div className="form-page">
    <div className="form-top"><Brand/><Link to="/" className="back-link">Back to website</Link></div>
    <div className="form-layout">
      <div className="form-aside"><span className="section-kicker">AI YOUNG INNOVATORS | SCHOOL CATEGORY</span><h1>Great ideas<br/>start with a<br/><em>first step.</em></h1><p>For students currently studying in Class 11th or Class 12th. No programming knowledge required.</p><div className="aside-fact"><CalendarDays/> <span><b>28 January 2027</b><small>SSVGI Campus, Bareilly</small></span></div><div className="aside-fact"><Users/> <span><b>2 to 3 students</b><small>All team members in Class 11th/12th</small></span></div><div className="aside-note"><ShieldCheck size={17}/> Submit your idea and PPT by 15 January 2027.</div></div>
      <form className="registration-card" onSubmit={submit}>
        <div className="form-card-head"><span className="section-kicker">TEAM REGISTRATION</span></div>
    {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-section"><h2>Tell us about your team.</h2><p>Register 2 to 3 students, all currently studying in Class 11th or Class 12th.</p>
          <label>Team name *<input value={form.teamName} onChange={e => set("teamName", e.target.value)} placeholder="e.g. Young Innovators" required/></label>
          <div className="input-grid">
            <label>Team leader full name *<input value={form.leaderName} onChange={e => set("leaderName", e.target.value)} placeholder="Your full name" required/></label>
            <label>Email address *<input type="email" value={form.leaderEmail} onChange={e => set("leaderEmail", e.target.value)} placeholder="name@example.com" required/></label>
            <label>Phone number *<input type="tel" autoComplete="tel" inputMode="tel" value={form.leaderPhone} onChange={e => set("leaderPhone", e.target.value)} placeholder="Contact number" required/></label>
            <label>School name *<input value={form.institution} onChange={e => set("institution", e.target.value)} placeholder="Senior secondary school" required/></label>
            <label>Team leader's class *<select value={form.leaderClass} onChange={e => set("leaderClass", e.target.value)} required><option value="">Select class</option><option value="11">Class 11th</option><option value="12">Class 12th</option></select></label>
          </div>
        </div>
        <div className="form-section"><h2>Who's on your team?</h2><p>Add 1 or 2 other students. Every team member must be in Class 11th or 12th.</p>
          <div className="member-lead"><span className="member-number">01</span><div><b>{form.leaderName || "Team leader"}</b><small>Team leader | Class {form.leaderClass || "11/12"} | {form.leaderEmail}</small></div><span className="member-tag">LEADER</span></div>
          {form.members.map((member, index) => <div className="member-fields" key={index}><div className="member-row-title"><b>Member {index + 2}</b>{form.members.length > 1 && <button type="button" onClick={() => removeMember(index)}>Remove</button>}</div>
            <label>Full name *<input value={member.name} onChange={e => updateMember(index, "name", e.target.value)} placeholder="Student full name" required/></label>
            <label>Class *<select value={member.studentClass} onChange={e => updateMember(index, "studentClass", e.target.value)} required><option value="">Select class</option><option value="11">Class 11th</option><option value="12">Class 12th</option></select></label>
            <label>Email (optional)<input type="email" value={member.email} onChange={e => updateMember(index, "email", e.target.value)} placeholder="name@example.com"/></label>
          </div>)}
          {form.members.length < 2 && <button type="button" className="add-member" onClick={addMember}>+ Add another member</button>}
          <small className="helper">Team size: 2 to 3 students total, including the team leader.</small>
        </div>
        <div className="form-section"><h2>Share your AI idea.</h2><p>Choose a focus area and activity, then explain the problem and your proposed solution.</p>
          <label>Choose a focus area *<select value={form.theme} onChange={e => set("theme", e.target.value)} required><option value="">Select a focus area</option>{themes.map(theme => <option key={theme.id} value={theme.title}>{theme.title}</option>)}</select></label>
          <label>Choose one activity *<select value={form.activity} onChange={e => set("activity", e.target.value)} required><option value="">Select an activity</option>{activities.map(activity => <option key={activity}>{activity}</option>)}</select></label>
          <label>Project / idea title *<input value={form.projectTitle} onChange={e => set("projectTitle", e.target.value)} placeholder="Give your idea a name" required/></label>
          <label>Problem you want to solve *<textarea rows="3" value={form.problemStatement} onChange={e => set("problemStatement", e.target.value)} placeholder="What problem have you noticed at school or in everyday life?" required/></label>
          <label>Proposed AI solution *<textarea rows="4" value={form.solution} onChange={e => set("solution", e.target.value)} placeholder="How could AI or a no-code tool help? What do you plan to build or present?" required/></label>
          <label className="upload-box"><UploadCloud size={25}/><b>{file ? file.name : "Upload your idea presentation (PPT/PDF) *"}</b><small>PowerPoint or PDF | Max 10 MB</small><input type="file" accept=".pdf,.ppt,.pptx" onChange={e => { const selected = e.target.files?.[0]; if (selected && selected.size > 10 * 1024 * 1024) { setError("File size must be 10 MB or less."); setFile(null); return; } setFile(selected || null); setError(""); }} required/></label>
        </div>
        <div className="form-section"><h2>Confirm your application.</h2>
          <label className="check-label"><input type="checkbox" checked={form.declaration} onChange={e => set("declaration", e.target.checked)}/><span>Our idea and presentation are our own work. We will credit third-party tools, datasets, and images, explain our solution, and use AI responsibly. *</span></label>
          <p className="fine-print">Shortlisting is based on your submitted idea and PPT. Selected teams will be contacted by 20 January 2027.</p>
        </div>
        <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Submitting..." : "Submit registration"} <ArrowUpRight size={17}/></button></div>
        <div className="form-secure"><LockKeyhole size={14}/> Your information is used for event registration and organiser communication.</div>
      </form>
    </div>
  </div>;
}

export default function App(){return <Routes><Route path="/" element={<Home/>}/><Route path="/register" element={<Register/>}/><Route path="/admin" element={<Navigate to="/admin/login" replace/>}/><Route path="/admin/login" element={<AdminLogin/>}/><Route path="/admin/dashboard/*" element={<AdminDashboard/>}/><Route path="*" element={<Home/>}/></Routes>}
