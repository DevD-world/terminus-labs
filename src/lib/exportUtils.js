import { jsPDF } from "jspdf";
import pptxgen from "pptxgenjs";

// 1. PDF Export Function
export const exportToPDF = (title, text, fileName = "Document.pdf") => {
  const doc = new jsPDF();
  const margin = 10;
  const pageWidth = doc.internal.pageSize.getWidth();
  
  doc.setFontSize(16);
  doc.text(title, margin, 20);
  
  doc.setFontSize(12);
  // This splits the AI text into lines that fit the page width
  const splitText = doc.splitTextToSize(text, pageWidth - margin * 2);
  doc.text(splitText, margin, 35);
  
  doc.save(fileName);
};

// 2. PowerPoint Export Function
export const exportToPPT = (title, text, fileName = "Presentation.pptx") => {
  let pptx = new pptxgen();
  let slide = pptx.addSlide();
  
  slide.addText(title, { x: 0.5, y: 0.5, fontSize: 24, color: "363636", bold: true });
  
  slide.addText(text, { 
    x: 0.5, y: 1.2, 
    fontSize: 14, 
    color: "666666", 
    width: "90%",
    bullet: true 
  });
  
  pptx.writeFile({ fileName: fileName });
};