# GBHSS LAKHI — AI Digital Portal & STBB Learning Hub

Official digital portal for **Government Boys Higher Secondary School Lakhi (GBHSS LAKHI)** — *“Knowledge is Power”*.

## Included Modules
1. **Home** — School portal dashboard with quick access & live study progress
2. **Study Hub** — Complete Sindh Textbook Board (STBB) Class 9–12 syllabus (Physics, Chemistry, Biology, Mathematics) with 3-screen navigation & Natural AI Voice Teacher
3. **Notes** — Save and organize study notes in MongoDB
4. **AI Assistant** — Powered by Google Gemini (`gemini-3.8-flash` / `gemini-2.5-flash`)
5. **Study Planner** — Schedule daily STBB study sessions
6. **My Progress** — Real-time progress tracking synced with MongoDB
7. **About School** — Official profile, motto, academic groups & facilities of GBHSS Lakhi

## How to Run
1. Ensure MongoDB is running locally (`mongodb://127.0.0.1:27017/GBHSS_LAKHI`).
2. Add your `GEMINI_API_KEY` in `.env` or inside the **AI Assistant** tab.
3. Run:
   ```bash
   npm install
   npm start
   ```
4. Open **http://localhost:3000**
