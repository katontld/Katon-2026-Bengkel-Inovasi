import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';
import { format } from 'date-fns';

const numericValues = (data, primaryKey, aggregateKey) =>
  data
    .map((row) => Number(row[primaryKey] ?? row[aggregateKey]))
    .filter(Number.isFinite);

const statisticRow = (label, values, precision) => {
  if (values.length === 0) return [label, '-', '-', '-'];
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  return [
    label,
    average.toFixed(precision),
    Math.min(...values).toFixed(precision),
    Math.max(...values).toFixed(precision),
  ];
};

const formatSensorValue = (row, primaryKey, aggregateKey, precision) => {
  const value = Number(row[primaryKey] ?? row[aggregateKey]);
  return Number.isFinite(value) ? value.toFixed(precision) : '-';
};

const tableTheme = {
  styles: {
    fontSize: 9,
    textColor: [31, 41, 55],
    fillColor: [255, 255, 255],
    lineColor: [203, 213, 225],
    lineWidth: 0.15,
    cellPadding: 2.5,
  },
  headStyles: {
    fillColor: [14, 116, 184],
    textColor: [255, 255, 255],
    fontStyle: 'bold',
  },
  alternateRowStyles: {
    fillColor: [239, 246, 255],
  },
};

export const generateReportPDF = async (elementId, fileName, title, subtitle) => {
  try {
    const element = document.getElementById(elementId);
    if (!element) {
      console.error('Element not found for PDF generation');
      return;
    }

    // Create canvas from HTML
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#FFFFFF',
      onclone: (clonedDocument) => {
        const clonedChart = clonedDocument.getElementById(elementId);
        if (!clonedChart) return;

        clonedChart.style.setProperty('background-color', '#FFFFFF', 'important');
        clonedChart.style.setProperty('color', '#0F172A', 'important');

        clonedChart.querySelectorAll('.recharts-cartesian-grid line').forEach((line) => {
          line.setAttribute('stroke', '#CBD5E1');
        });
        clonedChart.querySelectorAll('.recharts-cartesian-axis line, .recharts-cartesian-axis-tick-line').forEach((line) => {
          line.setAttribute('stroke', '#64748B');
        });
        clonedChart.querySelectorAll('.recharts-cartesian-axis-tick-value').forEach((label) => {
          label.setAttribute('fill', '#475569');
          label.setAttribute('stroke', 'none');
        });
        clonedChart.querySelectorAll('.recharts-legend-item-text').forEach((label) => {
          label.style.setProperty('color', '#334155', 'important');
        });
      },
    });

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    // Add title
    pdf.setFontSize(20);
    pdf.setTextColor(3, 105, 161);
    pdf.text(title, pageWidth / 2, 15, { align: 'center' });

    // Add subtitle
    pdf.setFontSize(12);
    pdf.setTextColor(71, 85, 105);
    pdf.text(subtitle, pageWidth / 2, 22, { align: 'center' });

    // Add timestamp
    pdf.setFontSize(10);
    pdf.text(`Generated: ${format(new Date(), 'yyyy-MM-dd HH:mm:ss')}`, pageWidth / 2, 28, {
      align: 'center',
    });

    // Fit the chart proportionally on a single landscape page.
    const maxWidth = pageWidth - 24;
    const maxHeight = pageHeight - 48;
    const scale = Math.min(maxWidth / canvas.width, maxHeight / canvas.height);
    const imgWidth = canvas.width * scale;
    const imgHeight = canvas.height * scale;
    const imageX = (pageWidth - imgWidth) / 2;
    const imageY = 34 + (maxHeight - imgHeight) / 2;
    pdf.addImage(imgData, 'PNG', imageX, imageY, imgWidth, imgHeight);

    // Add footer
    pdf.setFontSize(8);
    pdf.setTextColor(107, 114, 128); // gray-500
    const pageCount = pdf.internal.pages.length - 1;
    for (let i = 1; i <= pageCount; i++) {
      pdf.setPage(i);
      pdf.text(
        `Page ${i} of ${pageCount} | SOLVERE Water Quality Monitoring System`,
        pageWidth / 2,
        pageHeight - 5,
        { align: 'center' }
      );
    }

    // Save PDF
    pdf.save(fileName);
  } catch (error) {
    console.error('Error generating PDF:', error);
    alert('Failed to generate PDF: ' + error.message);
  }
};

export const generateDetailedReportPDF = (reportType, startDate, endDate, data) => {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  let yPosition = 20;

  // Header
  pdf.setFontSize(18);
  pdf.setTextColor(14, 165, 233);
  pdf.text('SOLVERE Water Quality Report', pageWidth / 2, yPosition, { align: 'center' });

  yPosition += 10;
  pdf.setFontSize(11);
  pdf.setTextColor(156, 163, 175);
  pdf.text(`${reportType.charAt(0).toUpperCase() + reportType.slice(1)} Report`, pageWidth / 2, yPosition, {
    align: 'center',
  });

  yPosition += 8;
  pdf.setFontSize(10);
  pdf.text(
    `Period: ${format(new Date(startDate), 'yyyy-MM-dd')} to ${format(new Date(endDate), 'yyyy-MM-dd')}`,
    pageWidth / 2,
    yPosition,
    { align: 'center' }
  );

  yPosition += 10;
  pdf.setTextColor(107, 114, 128);
  pdf.text(`Generated: ${format(new Date(), 'yyyy-MM-dd HH:mm:ss')}`, pageWidth / 2, yPosition, {
    align: 'center',
  });

  yPosition += 15;

  // Summary Statistics
  if (data.length > 0) {
    const phValues = numericValues(data, 'ph', 'ph_avg');
    const tdsValues = numericValues(data, 'tds', 'tds_avg');
    const turbidityValues = numericValues(data, 'turbidity', 'turb_avg');

    pdf.setFontSize(12);
    pdf.setTextColor(14, 165, 233);
    pdf.text('Summary Statistics', 15, yPosition);

    yPosition += 8;
    pdf.setFontSize(10);
    pdf.setTextColor(31, 41, 55);

    const summaryData = [
      ['Metric', 'Average', 'Min', 'Max'],
      statisticRow('pH', phValues, 2),
      statisticRow('TDS (PPM)', tdsValues, 1),
      statisticRow('Turbidity (NTU)', turbidityValues, 1),
    ];

    autoTable(pdf, {
      ...tableTheme,
      startY: yPosition,
      head: [summaryData[0]],
      body: summaryData.slice(1),
      headStyles: { ...tableTheme.headStyles, fontSize: 10 },
      margin: { left: 15, right: 15 },
    });

    yPosition = pdf.lastAutoTable.finalY + 15;
  }

  // Data Table
  if (data.length > 0) {
    pdf.setFontSize(12);
    pdf.setTextColor(14, 165, 233);
    pdf.text('Detailed Data', 15, yPosition);

    yPosition += 8;

    const tableData = data.slice(0, 50).map((row) => [
      row.timeLabel || format(new Date(row.timestamp), 'yyyy-MM-dd HH:mm'),
      formatSensorValue(row, 'ph', 'ph_avg', 2),
      formatSensorValue(row, 'tds', 'tds_avg', 1),
      formatSensorValue(row, 'turbidity', 'turb_avg', 1),
      formatSensorValue(row, 'temperature', 'temp_avg', 1),
    ]);

    autoTable(pdf, {
      ...tableTheme,
      startY: yPosition,
      head: [['Timestamp', 'pH', 'TDS (PPM)', 'Turbidity (NTU)', 'Temp (°C)']],
      body: tableData,
      styles: { ...tableTheme.styles, fontSize: 8 },
      margin: { left: 10, right: 10 },
      didDrawPage: (data) => {
        // Footer
        pdf.setFontSize(8);
        pdf.setTextColor(107, 114, 128);
        pdf.text(
          `Page ${data.pageNumber} of ${data.pageCount} | SOLVERE Water Quality Monitoring System`,
          pageWidth / 2,
          pageHeight - 10,
          { align: 'center' }
        );
      },
    });
  }

  // Save PDF
  const fileName = `solvere_${reportType}_${format(new Date(startDate), 'yyyy-MM-dd')}_to_${format(new Date(endDate), 'yyyy-MM-dd')}.pdf`;
  pdf.save(fileName);
};
