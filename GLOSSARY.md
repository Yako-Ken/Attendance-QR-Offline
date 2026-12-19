# Attendance QR

Terms for recording attendance in a lecture: who was present, who was absent, and how a student proves presence.

## Language

**Attendance Session**:
One lecture occurrence whose attendance is recorded. _Avoid_: Lecture (the teaching event in general, not the recording)

**Student Pass**:
The rotating code a **Student** displays from their own device for the teaching assistant to scan. _Avoid_: Student QR, ID card

**Screen Check-in Code**:
The short-lived rotating code displayed in the lecture space that a present **Student** scans to check in. _Avoid_: Session QR, projector code

**Roster**:
The saved list of **Students** belonging to a course or section, loaded once and reused across **Attendance Sessions**. _Avoid_: Excel sheet, student list file

**Absent**:
A **Student** on the **Roster** with no attendance record in an **Attendance Session**. Absence only exists relative to a **Roster**. _Avoid_: Missing, not scanned

**Quick Session**:
An **Attendance Session** recorded without a **Roster**, where attendance is simply whoever was recorded and no **Absent** judgement is made. _Avoid_: Ad-hoc session

**Reconciliation**:
The merge of cloud check-in submissions with TA-scanned records into one final record set, flagging duplicates and conflicts instead of double-counting them. An **Absent** judgement is final only after **Reconciliation**. _Avoid_: Sync (the transport; reconciliation is the merge decision)
