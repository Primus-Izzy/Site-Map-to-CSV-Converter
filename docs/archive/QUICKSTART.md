# Quick Start Guide

Get your Sitemap to CSV Converter running in minutes!

## Prerequisites

Make sure you have Node.js installed (version 18 or higher):

```bash
node --version
```

If you don't have Node.js, download it from [nodejs.org](https://nodejs.org/)

## Installation

1. Open your terminal in the project directory

2. Install dependencies:

```bash
npm install
```

This will install all required packages including Next.js, React, TypeScript, and the necessary libraries.

## Running the Development Server

Start the development server:

```bash
npm run dev
```

The application will be available at [http://localhost:3000](http://localhost:3000)

## First Steps

Once the server is running:

1. Open your browser to `http://localhost:3000`
2. Try uploading a sitemap XML file, or
3. Enter a sitemap URL (e.g., `https://example.com/sitemap.xml`)
4. View the parsed data in the preview table
5. Click "Download CSV" to export your data

## Building for Production

To create a production build:

```bash
npm run build
```

Then start the production server:

```bash
npm start
```

## Troubleshooting

### Port Already in Use

If port 3000 is already in use, you can specify a different port:

```bash
npm run dev -- -p 3001
```

### Dependencies Installation Failed

Try clearing the npm cache and reinstalling:

```bash
npm cache clean --force
npm install
```

### Type Errors

Run the type checker to see detailed errors:

```bash
npm run type-check
```

## Testing the Application

### Test with a File

1. Create a simple sitemap.xml file:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/page1</loc>
    <lastmod>2024-01-15</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>https://example.com/page2</loc>
    <lastmod>2024-01-14</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
```

2. Save it and upload through the web interface

### Test with a URL

Try fetching a public sitemap:
- `https://www.example.com/sitemap.xml` (if available)
- Any website's sitemap URL

## Next Steps

- Read the full [README.md](README.md) for detailed documentation
- Check [TECHNICAL_SPEC.md](TECHNICAL_SPEC.md) for architecture details
- Customize the UI components in `src/components/`
- Add new features or modify existing ones

## Common Use Cases

### Convert Multiple Sitemaps

If you have a sitemap index file, the app will automatically:
1. Detect it's an index file
2. Fetch all referenced sitemaps
3. Combine the data
4. Generate a single CSV

### Large Sitemaps

The preview shows 20 URLs per page. All URLs are included in the CSV download.

### Custom Modifications

To change the CSV columns, edit:
- `src/lib/csvConverter.ts` - Modify the `CsvRow` interface and conversion logic

To add new UI features, create components in:
- `src/components/` - Add your new components here

## Support

If you encounter issues:
1. Check the browser console for errors
2. Check the terminal for server-side errors
3. Refer to the troubleshooting section above
4. Open an issue on GitHub

## Development Tips

- Hot reload is enabled - changes will automatically refresh
- Use TypeScript for type safety
- Follow the existing code structure
- Test with various sitemap formats
- Check the Network tab for API request issues

Happy converting!
