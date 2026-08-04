# Contributing to Sitemap Tools Suite

Thank you for considering contributing to the Sitemap Tools Suite! This document provides guidelines and information for contributors.

## Table of Contents

1. [Code of Conduct](#code-of-conduct)
2. [Getting Started](#getting-started)
3. [How to Contribute](#how-to-contribute)
4. [Development Setup](#development-setup)
5. [Coding Standards](#coding-standards)
6. [Commit Guidelines](#commit-guidelines)
7. [Pull Request Process](#pull-request-process)
8. [Issue Guidelines](#issue-guidelines)
9. [Feature Requests](#feature-requests)
10. [Testing](#testing)

---

## Code of Conduct

### Our Pledge

We are committed to providing a welcoming and inclusive environment for all contributors.

### Expected Behavior

- Be respectful and considerate
- Welcome newcomers and help them learn
- Accept constructive criticism gracefully
- Focus on what's best for the community
- Show empathy towards others

### Unacceptable Behavior

- Harassment or discriminatory language
- Personal attacks or trolling
- Publishing others' private information
- Any conduct that would be inappropriate in a professional setting

---

## Getting Started

### Prerequisites

- Node.js 18 or higher
- npm, yarn, or pnpm
- Git
- A code editor (VS Code recommended)

### Quick Setup

```bash
# Fork and clone the repository
git clone https://github.com/your-username/sitemap-tools-suite.git
cd sitemap-tools-suite

# Install dependencies
npm install

# Run development server
npm run dev
```

---

## How to Contribute

### Types of Contributions

We welcome various types of contributions:

1. **Bug Fixes** - Fix issues and improve stability
2. **Features** - Add new functionality
3. **Documentation** - Improve or add documentation
4. **Tests** - Add or improve test coverage
5. **Performance** - Optimize existing code
6. **Design** - Improve UI/UX
7. **Examples** - Add sample files or tutorials

### First-Time Contributors

Look for issues labeled:
- `good first issue` - Perfect for newcomers
- `help wanted` - We need assistance
- `documentation` - Documentation improvements

---

## Development Setup

### 1. Fork the Repository

Click the "Fork" button on GitHub to create your copy.

### 2. Clone Your Fork

```bash
git clone https://github.com/your-username/sitemap-tools-suite.git
cd sitemap-tools-suite
```

### 3. Add Upstream Remote

```bash
git remote add upstream https://github.com/original-owner/sitemap-tools-suite.git
```

### 4. Create a Branch

```bash
git checkout -b feature/your-feature-name
# or
git checkout -b fix/bug-description
```

### 5. Make Changes

Edit files, add features, fix bugs.

### 6. Test Your Changes

```bash
npm run dev  # Test locally
npm run build  # Ensure it builds
npm run lint  # Check for linting errors
npm run type-check  # Check TypeScript
```

### 7. Commit Changes

```bash
git add .
git commit -m "feat: add new feature"
```

### 8. Push to Your Fork

```bash
git push origin feature/your-feature-name
```

### 9. Create Pull Request

Go to GitHub and create a pull request from your branch.

---

## Coding Standards

### TypeScript

- Use TypeScript for all new files
- Enable strict mode
- Define proper types, avoid `any`
- Use interfaces for object shapes
- Export types from `src/types/`

```typescript
// Good
interface SitemapEntry {
  loc: string;
  lastmod?: string;
}

// Avoid
const data: any = {...}
```

### React Components

- Use functional components with hooks
- Prop types using TypeScript interfaces
- Use `'use client'` directive when needed
- Keep components focused and reusable

```typescript
'use client';

import * as React from 'react';

interface MyComponentProps {
  title: string;
  onSubmit: () => void;
}

export function MyComponent({ title, onSubmit }: MyComponentProps) {
  return (
    <div>
      <h1>{title}</h1>
      <button onClick={onSubmit}>Submit</button>
    </div>
  );
}
```

### File Organization

```
src/
├── app/              # Next.js app routes
├── components/       # React components
│   ├── ui/          # Base UI components
│   └── [Feature].tsx # Feature components
├── lib/             # Utility functions
└── types/           # TypeScript types
```

### Naming Conventions

- **Components**: PascalCase (`FileUpload.tsx`)
- **Utilities**: camelCase (`sitemapParser.ts`)
- **Types**: PascalCase (`SitemapEntry`)
- **Functions**: camelCase (`parseXML()`)
- **Constants**: UPPER_SNAKE_CASE (`MAX_FILE_SIZE`)

### Code Style

- Use 2 spaces for indentation
- Use single quotes for strings
- Add semicolons
- Use template literals for string interpolation
- Prefer const over let
- Use arrow functions

```typescript
// Good
const greeting = `Hello, ${name}!`;
const add = (a: number, b: number): number => a + b;

// Avoid
var greeting = "Hello, " + name + "!";
function add(a, b) { return a + b; }
```

### Comments

- Write clear, concise comments
- Explain "why", not "what"
- Use JSDoc for functions

```typescript
/**
 * Parses XML sitemap content into structured entries
 * @param xmlContent - Raw XML string from sitemap file
 * @returns Parsed sitemap entries with errors if any
 */
export function parseSitemap(xmlContent: string): ParseResult {
  // Implementation
}
```

---

## Commit Guidelines

### Commit Message Format

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Types

- `feat:` - New feature
- `fix:` - Bug fix
- `docs:` - Documentation changes
- `style:` - Code style changes (formatting)
- `refactor:` - Code refactoring
- `perf:` - Performance improvements
- `test:` - Adding tests
- `chore:` - Build process or auxiliary tool changes

### Examples

```bash
feat(converter): add Excel export functionality

Add ability to export sitemap data to Excel format.
Uses HTML table format compatible with Excel.

Closes #123

---

fix(parser): handle malformed XML gracefully

Previously, malformed XML would crash the parser.
Now returns error message to user.

Fixes #456

---

docs(readme): update installation instructions

Add troubleshooting section for common npm install issues.
```

### Scope

Optional, describes affected area:
- `converter` - Sitemap converter
- `analytics` - Analytics dashboard
- `comparison` - Comparison tool
- `merger` - Sitemap merger
- `ui` - UI components
- `api` - API routes

---

## Pull Request Process

### Before Submitting

1. ✅ Update your branch with latest upstream
2. ✅ Run all tests and linting
3. ✅ Update documentation if needed
4. ✅ Add/update tests for your changes
5. ✅ Ensure build succeeds

### PR Title

Use the same format as commit messages:

```
feat(analytics): add domain distribution chart
```

### PR Description Template

```markdown
## Description
Brief description of changes

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Documentation update

## Testing
How was this tested?

## Screenshots (if applicable)
Add screenshots for UI changes

## Checklist
- [ ] Code follows style guidelines
- [ ] Self-reviewed code
- [ ] Commented complex areas
- [ ] Updated documentation
- [ ] No new warnings
- [ ] Added tests
- [ ] All tests pass
- [ ] Dependent changes merged

## Related Issues
Closes #123
Related to #456
```

### Review Process

1. Automated checks must pass
2. At least one maintainer review required
3. Address all review comments
4. Maintainer will merge when approved

### After Merge

- Delete your branch
- Pull latest changes from upstream
- Celebrate! 🎉

---

## Issue Guidelines

### Before Creating an Issue

1. Search existing issues
2. Check if it's already fixed in main branch
3. Verify it's not a local environment issue

### Bug Reports

Use this template:

```markdown
**Describe the bug**
A clear description of the bug.

**To Reproduce**
Steps to reproduce:
1. Go to '...'
2. Click on '...'
3. See error

**Expected behavior**
What should happen.

**Screenshots**
If applicable.

**Environment**
- OS: [e.g., Windows 10, macOS 14]
- Browser: [e.g., Chrome 120]
- Node version: [e.g., 18.17.0]
- App version: [e.g., 1.0.0]

**Additional context**
Any other relevant information.
```

### Feature Requests

```markdown
**Is your feature request related to a problem?**
Description of the problem.

**Describe the solution you'd like**
Clear description of desired outcome.

**Describe alternatives considered**
Alternative solutions or features.

**Additional context**
Mockups, examples, etc.
```

---

## Feature Requests

### Proposing New Features

1. Create an issue with `feature request` label
2. Describe the feature clearly
3. Explain the use case
4. Discuss with maintainers
5. Wait for approval before implementing

### Feature Implementation

1. Get approval first
2. Create a branch
3. Implement the feature
4. Add tests
5. Update documentation
6. Submit PR

---

## Testing

### Manual Testing

Test your changes thoroughly:

1. **Converter Tab**
   - Upload files
   - Fetch URLs
   - Export to all formats

2. **Analytics Tab**
   - Load sitemap
   - Verify statistics

3. **CSV to XML Tab**
   - Upload CSV
   - Convert to XML

4. **Compare Tab**
   - Upload two sitemaps
   - Review comparison

5. **Merge Tab**
   - Upload multiple sitemaps
   - Test merge options

### Browser Testing

Test in:
- Chrome (latest)
- Firefox (latest)
- Safari (latest)
- Edge (latest)

### Responsive Testing

Test on:
- Desktop (1920x1080)
- Tablet (768x1024)
- Mobile (375x667)

---

## Questions?

- Open a GitHub Discussion
- Join our community chat
- Email the maintainers

---

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

---

## Recognition

Contributors will be:
- Listed in CONTRIBUTORS.md
- Mentioned in release notes
- Appreciated in the community!

---

Thank you for contributing to Sitemap Tools Suite! 🙏
