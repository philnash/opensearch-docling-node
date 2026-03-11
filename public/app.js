// Global state
let chatHistory = [];
let contextCounter = 0;
let currentDisplayedFileId = null;

// Tab switching
function switchTab(tabId) {
  // Hide all tabs
  document.querySelectorAll(".tab-content").forEach((content) => {
    content.classList.remove("active");
  });
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.remove("active");
  });

  // Show selected tab
  document.getElementById(tabId).classList.add("active");
  event.target.classList.add("active");

  // Load files when switching to file management
  if (tabId === "file-management") {
    loadFiles();
  }
}

// Parse to Markdown
async function parseToMarkdown() {
  const fileInput = document.getElementById("markdown-file");
  const outputDiv = document.getElementById("markdown-output");
  const contentPre = document.getElementById("markdown-content");
  const errorDiv = document.getElementById("markdown-error");
  const btnText = document.getElementById("markdown-btn-text");

  if (!fileInput.files[0]) {
    showError(errorDiv, "Please select a file");
    return;
  }

  const formData = new FormData();
  formData.append("file", fileInput.files[0]);

  btnText.innerHTML = 'Processing... <span class="loading"></span>';
  errorDiv.innerHTML = "";
  outputDiv.style.display = "none";

  try {
    const response = await fetch("/api/parse/markdown", {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to parse document");
    }

    // Extract markdown property from response object
    const markdownContent = data.markdown || data;
    contentPre.textContent =
      typeof markdownContent === "string"
        ? markdownContent
        : JSON.stringify(markdownContent, null, 2);
    outputDiv.style.display = "block";
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "Parse to Markdown";
  }
}

// Parse to Chunks
async function parseToChunks() {
  const fileInput = document.getElementById("chunks-file");
  const outputDiv = document.getElementById("chunks-output");
  const errorDiv = document.getElementById("chunks-error");
  const btnText = document.getElementById("chunks-btn-text");

  if (!fileInput.files[0]) {
    showError(errorDiv, "Please select a file");
    return;
  }

  const formData = new FormData();
  formData.append("file", fileInput.files[0]);

  btnText.innerHTML = 'Processing... <span class="loading"></span>';
  errorDiv.innerHTML = "";
  outputDiv.style.display = "none";

  try {
    const response = await fetch("/api/parse/chunks", {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to parse document");
    }

    displayChunks(outputDiv, data.chunks);
    outputDiv.style.display = "block";
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "Parse to Chunks";
  }
}

// Display chunks
function displayChunks(container, chunks) {
  container.innerHTML = "";
  chunks.forEach((chunk, index) => {
    const chunkCard = document.createElement("div");
    chunkCard.className = "chunk-card";
    chunkCard.innerHTML = `
            <h4>Chunk ${index + 1}</h4>
            <p><strong>Page:</strong> ${chunk.page || "N/A"}</p>
            <p>${escapeHtml(chunk.text)}</p>
        `;
    container.appendChild(chunkCard);
  });
}

// Upload and Store
async function uploadAndStore() {
  const fileInput = document.getElementById("store-file");
  const successDiv = document.getElementById("store-success");
  const errorDiv = document.getElementById("store-error");
  const btnText = document.getElementById("store-btn-text");

  if (!fileInput.files[0]) {
    showError(errorDiv, "Please select a file");
    return;
  }

  const formData = new FormData();
  formData.append("file", fileInput.files[0]);

  btnText.innerHTML = 'Uploading... <span class="loading"></span>';
  errorDiv.innerHTML = "";
  successDiv.innerHTML = "";

  try {
    const response = await fetch("/api/files", {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to upload file");
    }

    successDiv.innerHTML = `
            <div class="success-message">
                <h3>✅ File Uploaded Successfully!</h3>
                <p><strong>File ID:</strong> ${data.fileId}</p>
                <p><strong>Chunks Created:</strong> ${data.chunkCount}</p>
            </div>
        `;
    fileInput.value = "";
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "Upload & Store";
  }
}

// Load Files
async function loadFiles() {
  const listDiv = document.getElementById("files-list");
  const errorDiv = document.getElementById("files-error");
  const btnText = document.getElementById("refresh-btn-text");

  btnText.innerHTML = '🔄 Loading... <span class="loading"></span>';
  errorDiv.innerHTML = "";
  currentDisplayedFileId = null; // Reset when refreshing file list

  try {
    const response = await fetch("/api/files", {
      cache: "no-cache",
      headers: {
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to load files");
    }

    displayFiles(listDiv, data.files);
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "🔄 Refresh Files";
  }
}

// Display Files
function displayFiles(container, files) {
  if (!files || files.length === 0) {
    container.innerHTML = `
            <div class="empty-state">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                </svg>
                <p>No files uploaded yet</p>
            </div>
        `;
    return;
  }

  container.innerHTML = '<ul class="file-list"></ul>';
  const list = container.querySelector(".file-list");

  files.forEach((file) => {
    const li = document.createElement("li");
    li.className = "file-item-wrapper";
    li.innerHTML = `
            <div class="file-item">
                <div class="file-info" onclick="loadFileChunks('${file.id}', '${escapeHtml(file.name)}')" style="cursor: pointer;">
                    <strong>${escapeHtml(file.name)}</strong>
                    <small>ID: ${file.id}</small>
                </div>
                <button class="danger" onclick="deleteFile('${file.id}')">Delete</button>
            </div>
            <div id="chunks-${file.id}" class="file-chunks-container" style="display: none;"></div>
        `;
    list.appendChild(li);
  });
}

// Load and display chunks for a specific file
async function loadFileChunks(fileId, fileName, append = false) {
  const chunksContainer = document.getElementById(`chunks-${fileId}`);
  const errorDiv = document.getElementById("files-error");

  if (!chunksContainer) return;

  // Check if chunks are already loaded
  const hasContent = chunksContainer.children.length > 0;

  // If clicking the same file and not appending, toggle visibility
  if (currentDisplayedFileId === fileId && !append) {
    chunksContainer.style.display = "none";
    currentDisplayedFileId = null;
    return;
  }

  // Hide all other file chunks
  if (!append) {
    document.querySelectorAll(".file-chunks-container").forEach((container) => {
      container.style.display = "none";
    });
  }

  // If already loaded and not appending, just show it
  if (hasContent && !append) {
    chunksContainer.style.display = "block";
    currentDisplayedFileId = fileId;
    return;
  }

  // Calculate offset for pagination
  const from = append
    ? chunksContainer.querySelectorAll(".chunk-card").length
    : 0;
  const size = 10;

  // Otherwise, fetch from server
  if (!append) {
    chunksContainer.style.display = "block";
    chunksContainer.innerHTML =
      'Loading chunks... <span class="loading"></span>';
    errorDiv.innerHTML = "";
    currentDisplayedFileId = fileId;
  } else {
    // Show loading indicator for "Load More"
    const loadMoreBtn = chunksContainer.querySelector(".load-more-btn");
    if (loadMoreBtn) {
      loadMoreBtn.innerHTML = 'Loading... <span class="loading"></span>';
      loadMoreBtn.disabled = true;
    }
  }

  try {
    const response = await fetch(
      `/api/files/${fileId}/chunks?from=${from}&size=${size}`,
    );
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to load chunks");
    }

    if (!data.chunks || data.chunks.length === 0) {
      if (!append) {
        chunksContainer.innerHTML = `
          <div class="chunks-section">
            <h3>Chunks for: ${fileName}</h3>
            <p>No chunks found for this file.</p>
          </div>
        `;
      }
      return;
    }

    if (append) {
      // Append new chunks to existing container
      const chunksDiv = chunksContainer.querySelector(".chunks-container");
      const loadMoreBtn = chunksContainer.querySelector(".load-more-btn");

      data.chunks.forEach((chunk, index) => {
        const chunkCard = document.createElement("div");
        chunkCard.className = "chunk-card";
        chunkCard.innerHTML = `
          <h4>Chunk ${from + index + 1}</h4>
          <p>${escapeHtml(chunk.text || "No text available")}</p>
        `;
        chunksDiv.insertBefore(chunkCard, loadMoreBtn);
      });

      // Update or remove "Load More" button
      const loadedCount =
        chunksContainer.querySelectorAll(".chunk-card").length;
      if (loadedCount >= data.total) {
        loadMoreBtn.remove();
      } else {
        loadMoreBtn.innerHTML = `Load More (${loadedCount} of ${data.total})`;
        loadMoreBtn.disabled = false;
      }

      // Update total count
      const countP = chunksContainer.querySelector(".chunk-count");
      if (countP) {
        countP.textContent = `Showing ${loadedCount} of ${data.total} chunks`;
      }
    } else {
      // Initial load
      const hasMore = data.count < data.total;
      chunksContainer.innerHTML = `
        <div class="chunks-section">
          <h3>Chunks for: ${fileName}</h3>
          <p class="chunk-count">Showing ${data.count} of ${data.total} chunks</p>
          <div class="chunks-container">
            ${data.chunks
              .map(
                (chunk, index) => `
              <div class="chunk-card">
                <h4>Chunk ${index + 1}</h4>
                <p>${escapeHtml(chunk.text || "No text available")}</p>
              </div>
            `,
              )
              .join("")}
            ${hasMore ? `<button class="load-more-btn" onclick="loadFileChunks('${fileId}', '${escapeHtml(fileName)}', true)">Load More (${data.count} of ${data.total})</button>` : ""}
          </div>
        </div>
      `;
    }
  } catch (error) {
    showError(errorDiv, error.message);
    if (!append) {
      chunksContainer.innerHTML = "";
      chunksContainer.style.display = "none";
      currentDisplayedFileId = null;
    }
  }
}

// Delete File
async function deleteFile(fileId) {
  if (!confirm("Are you sure you want to delete this file?")) {
    return;
  }

  const errorDiv = document.getElementById("files-error");
  errorDiv.innerHTML = "";

  // Find and immediately remove the file item from DOM for instant feedback
  const fileItem = document
    .querySelector(`[onclick*="loadFileChunks('${fileId}'"]`)
    ?.closest(".file-item-wrapper");
  if (fileItem) {
    fileItem.style.opacity = "0.5";
    fileItem.style.pointerEvents = "none";
  }

  try {
    const response = await fetch(`/api/files/${fileId}`, {
      method: "DELETE",
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to delete file");
    }

    // Remove the file item from DOM immediately
    if (fileItem) {
      fileItem.remove();
    }

    // Also refresh the list to ensure consistency
    await loadFiles();
  } catch (error) {
    // Restore the file item if deletion failed
    if (fileItem) {
      fileItem.style.opacity = "1";
      fileItem.style.pointerEvents = "auto";
    }
    showError(errorDiv, error.message);
  }
}

// Send Chat Message
async function sendMessage() {
  const input = document.getElementById("chat-input");
  const messagesDiv = document.getElementById("chat-messages");
  const errorDiv = document.getElementById("chat-error");
  const btnText = document.getElementById("send-btn-text");
  const message = input.value.trim();

  if (!message) return;

  // Clear empty state
  const emptyState = messagesDiv.querySelector(".empty-state");
  if (emptyState) {
    emptyState.remove();
  }

  // Add user message
  addMessage("user", message);
  chatHistory.push({ role: "user", content: message });
  input.value = "";
  errorDiv.innerHTML = "";

  btnText.innerHTML = 'Sending... <span class="loading"></span>';
  input.disabled = true;

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: message,
        history: chatHistory.slice(0, -1), // Don't include the message we just added
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to get response");
    }

    // Add bot message with context
    addMessage("bot", data.answer, data.chunks);
    chatHistory.push({ role: "assistant", content: data.answer });

    // Scroll to bottom
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "Send";
    input.disabled = false;
    input.focus();
  }
}

// Add Message to Chat
function addMessage(role, content, context = null) {
  const messagesDiv = document.getElementById("chat-messages");
  const messageDiv = document.createElement("div");
  messageDiv.className = `message ${role}`;

  let html = `<div class="message-content">${escapeHtml(content)}</div>`;

  if (context && context.length > 0) {
    const contextId = `context-${contextCounter++}`;
    html += `
            <div class="context-section">
                <button class="context-toggle" onclick="toggleContext('${contextId}')">
                    📚 View Context (${context.length} chunks)
                </button>
                <div id="${contextId}" class="context-content">
                    ${context
                      .map(
                        (chunk, i) => `
                        <div class="context-chunk">
                            <strong>Chunk ${i + 1} (Page ${chunk.page || "N/A"})</strong>
                            <p>${escapeHtml(chunk.text)}</p>
                        </div>
                    `,
                      )
                      .join("")}
                </div>
            </div>
        `;
  }

  messageDiv.innerHTML = html;
  messagesDiv.appendChild(messageDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// Toggle Context Visibility
function toggleContext(contextId) {
  const contextDiv = document.getElementById(contextId);
  contextDiv.classList.toggle("show");
}

// Clear Chat
function clearChat() {
  if (
    chatHistory.length > 0 &&
    !confirm("Are you sure you want to clear the chat history?")
  ) {
    return;
  }

  chatHistory = [];
  const messagesDiv = document.getElementById("chat-messages");
  messagesDiv.innerHTML = `
        <div class="empty-state">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path>
            </svg>
            <p>Start a conversation by typing a message below</p>
        </div>
    `;
}

// Handle Enter Key in Chat
function handleChatKeyPress(event) {
  if (event.key === "Enter") {
    sendMessage();
  }
}

// Utility Functions
function showError(container, message) {
  container.innerHTML = `
        <div class="error-message">
            <strong>❌ Error:</strong> ${escapeHtml(message)}
        </div>
    `;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Initialize
document.addEventListener("DOMContentLoaded", () => {
  // Load files on initial load if on file management tab
  if (document.getElementById("file-management").classList.contains("active")) {
    loadFiles();
  }
});

// Made with Bob
