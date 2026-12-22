# Database Documentation

AdaptiveFit uses **MongoDB** via **Mongoose 9** (`^9.10.4`) (`VERIFIED`: `server/src/config/database.ts`, `server/package.json`). There are **4 collections/models** (`User`, `FitnessProfile`, `WorkoutPlan`, `WorkoutLog`).

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o| FitnessProfile : "has one (unique userId)"
    User ||--o{ WorkoutPlan : "owns many"
    User ||--o{ WorkoutLog : "logs many"
    WorkoutPlan ||--o{ WorkoutLog : "tracked by"
    WorkoutPlan ||--|{ WorkoutDay : "embeds 7"
    WorkoutDay ||--o{ Exercise : "embeds"
    WorkoutLog ||--o{ WorkoutExerciseLog : "embeds"

    User {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash
        date createdAt
        date updatedAt
    }

    FitnessProfile {
        ObjectId _id PK
        ObjectId userId FK, UK
        string goal
        string experienceLevel
        string trainingLocation
        string[] equipment
        string[] availableDays
        number sessionDuration
        string[] preferredActivities
        string[] excludedExercises
        string sport
        string sportName
        string additionalNotes
    }

    WorkoutPlan {
        ObjectId _id PK
        ObjectId userId FK
        string title
        string summary
        string goal
        string experienceLevel
        number totalWeeks
        number weekNumber
        string status
        object aiMetadata
        date createdAt
    }

    WorkoutLog {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId planId FK
        string planDayId
        number dayIndex
        date workoutDate
        string dayName
        string focus
        number plannedDuration
        number actualDuration
        string status
        date startedAt
        date completedAt
    }
```

---

## 2. Collection Schemas

### 2.1 `users` (`server/src/models/User.ts` — `VERIFIED`)

| Field | Type | Constraints / Defaults | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Primary Key | Auto-generated |
| `name` | `String` | `required: true`, `trim: true` | Display name |
| `email` | `String` | `required: true`, `unique: true`, `lowercase: true`, `trim: true` | Unique index on `email` |
| `passwordHash` | `String` | `required: true` | `bcrypt` hash (10 salt rounds); stripped by `UserSchema.methods.toJSON` |
| `createdAt`, `updatedAt` | `Date` | Mongoose `timestamps: true` | Auto-managed |

---

### 2.2 `fitnessprofiles` (`server/src/models/FitnessProfile.ts` — `VERIFIED`)

| Field | Type | Constraints / Defaults | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Primary Key | Auto-generated |
| `userId` | `ObjectId` | `ref: 'User'`, `required: true`, `unique: true` | Enforces 1:1 user-to-profile relationship |
| `goal` | `String` | `required: true`, enum: `general_fitness`, `strength`, `endurance`, `weight_management`, `sports_performance`, `mobility` | |
| `experienceLevel` | `String` | `required: true`, enum: `beginner`, `intermediate`, `advanced` | |
| `trainingLocation` | `String` | `required: true`, enum: `home`, `gym`, `both` | |
| `equipment` | `[String]` | `required: true` on elements | Free-text + curated equipment strings |
| `availableDays` | `[String]` | `required: true` on elements, enum: `monday`..`sunday` | Lowercase weekday names |
| `sessionDuration` | `Number` | `required: true`, `min: 1` (Zod allows `5..300`) | Target minutes per session |
| `preferredActivities` | `[String]` | Optional array | |
| `excludedExercises` | `[String]` | Optional array | |
| `sport` | `String` | `required: true`, enum: `none`, `cricket`, `football`, `basketball`, `tennis`, `other` | |
| `sportName` | `String` | Optional | Required by Zod when `sport === 'other'` |
| `additionalNotes` | `String` | Optional | Max 2000 chars in Zod |
| `createdAt`, `updatedAt` | `Date` | `timestamps: true` | |

---

### 2.3 `workoutplans` (`server/src/models/WorkoutPlan.ts` — `VERIFIED`)

| Field | Type | Constraints / Defaults | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Primary Key | |
| `userId` | `ObjectId` | `ref: 'User'`, `required: true` | Data ownership scope |
| `title` | `String` | `required: true` | |
| `summary` | `String` | `required: true` | |
| `goal` | `String` | `required: true`, enum `FitnessGoal` | Taken from `FitnessProfile` during normalization |
| `experienceLevel` | `String` | `required: true`, enum `ExperienceLevel` | Taken from `FitnessProfile` during normalization |
| `totalWeeks` | `Number` | `required: true`, `min: 1`, `default: 1` | |
| `weekNumber` | `Number` | `required: true`, `min: 1`, `default: 1` | |
| `status` | `String` | `required: true`, enum: `draft`, `generated`, `completed`, `default: 'generated'` | |
| `days` | `[WorkoutDay]` | Embedded array (7 days normalized `0..6`) | See embedded schema below |
| `aiMetadata` | `Object` | Embedded object | `model`, `promptVersion`, `generatedAt`, `generationDurationMs`, `generationType`, `generationKey` |
| `createdAt`, `updatedAt` | `Date` | `timestamps: true` | |

**Embedded `WorkoutDay`:**
- `dayIndex` (`Number`, `required`, `0..6`), `dayName` (`String`, `required`, `monday..sunday`), `focus` (`String`, `required`), `estimatedDuration` (`Number`, `required`, `min: 0`), `restDay` (`Boolean`, `required`, `default: false`), `exercises` (`[Exercise]`).

**Embedded `Exercise`:**
- `exerciseId` (`String`, optional), `name` (`String`, `required`), `category` (`String`, `required`, enum: `strength`, `cardio`, `flexibility`, `balance`, `core`), `muscleGroup` (`String`), `equipment` (`String`), `sets` (`Number`), `reps` (`Number`), `durationSeconds` (`Number`), `restSeconds` (`Number`, `default: 60`), `intensity` (`String`, enum: `low`, `moderate`, `high`), `instructions` (`String`, `required`), `safetyNotes` (`String`), `alternatives` (`[String]`, `default: []`).

**Indexes (`WorkoutPlanSchema`):**
- `{ userId: 1, createdAt: -1 }`
- `{ userId: 1, status: 1 }`

---

### 2.4 `workoutlogs` (`server/src/models/WorkoutLog.ts` — `VERIFIED`)

| Field | Type | Constraints / Defaults | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Primary Key | |
| `userId` | `ObjectId` | `ref: 'User'`, `required: true` | |
| `planId` | `ObjectId` | `ref: 'WorkoutPlan'`, `required: true` | Parent plan reference |
| `planDayId` | `String` | `required: true` | Format: `${planId}-day${dayIndex}` |
| `dayIndex` | `Number` | `required: true`, `min: 0`, `max: 6` | |
| `workoutDate` | `Date` | `required: true` | Session start timestamp |
| `dayName` | `String` | `required: true` | e.g., `monday` |
| `focus` | `String` | `required: true` | Copied from plan day |
| `plannedDuration` | `Number` | `required: true`, `min: 0` | Minutes copied from plan day |
| `actualDuration` | `Number` | `required: true`, `min: 0`, `default: 0` | Computed on complete/abandon: `Math.floor((now - startedAt) / 60000)` |
| `status` | `String` | `required: true`, enum: `in_progress`, `completed`, `abandoned`, `default: 'in_progress'` | |
| `exercises` | `[WorkoutExerciseLog]` | Embedded subdocuments (`_id: true`) | Copied from `plan.days[dayIndex].exercises` at start |
| `startedAt` | `Date` | `required: true`, `default: Date.now` | |
| `completedAt` | `Date` | `default: null` | Set when completed |
| `notes` | `String` | Optional | |
| `createdAt`, `updatedAt` | `Date` | `timestamps: true` | |

**Embedded `WorkoutExerciseLog`:**
- `_id` (`ObjectId`), `exerciseId` (`String`, `default: ''`), `exerciseName` (`String`, `required`), `plannedSets`, `plannedReps`, `plannedDuration`, `actualSets`, `actualReps`, `actualDuration`, `completed` (`Boolean`, `default: false`), `skipped` (`Boolean`, `default: false`), `notes` (`String`).

**Indexes (`WorkoutLogSchema`):**
- `{ userId: 1, createdAt: -1 }`
- `{ userId: 1, status: 1 }`
- `{ planId: 1 }`
- `{ userId: 1, workoutDate: -1 }`
- **Partial Unique Index:** `{ userId: 1, planId: 1, dayIndex: 1 }` with `partialFilterExpression: { status: 'in_progress' }` — prevents concurrent active sessions for the same plan day (`VERIFIED`).

---

## 3. Data Lifecycle & Important Queries

- **Creation:**
  - `User` created in `AuthService.register()` with `bcryptjs` hash.
  - `FitnessProfile` created/upserted in `ProfileService.createOrUpdateProfile()`.
  - `WorkoutPlan` created by `WorkoutPlanService.save()` after Gemini + Zod + `normalizeWorkoutPlan()`.
  - `WorkoutLog` created by `WorkoutLogService.startWorkout()`, snapshotting planned exercises so subsequent plan edits or deletions do not corrupt historical logs.
- **Updates:**
  - `WorkoutPlan` supports positional `$set` updates for `days.${dayIndex}.exercises.${exerciseIndex}` (substitution) and `days.${dayIndex}` (day regeneration) via `WorkoutPlan.findOneAndUpdate`.
  - `WorkoutLog` updates `exercises` / `notes` / `actualDuration` while `status === 'in_progress'`, and transitions atomically to `completed` or `abandoned` via `findOneAndUpdate({ _id, userId, status: 'in_progress' }, ...)`.
- **Deletion:**
  - Only `WorkoutPlan` exposes a delete operation (`WorkoutPlan.findOneAndDelete({ _id: planId, userId })`). Deleting a plan does **not** cascade-delete associated `WorkoutLog` documents (`VERIFIED`).
- **Analytics Aggregations (`server/src/services/analyticsService.ts` — `VERIFIED`):**
  - `getSummary` runs 4 `WorkoutLog.aggregate` pipelines (`completed` totals, `abandoned` count, daily `frequency` since `cutoff`, daily `plannedVsActual`, and `$unwind: '$exercises'` `exercisePerformance`), plus `countDocuments` and a `find().sort({ completedAt: -1 }).limit(5)` query for `recentActivity`.
