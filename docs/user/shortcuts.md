# Keyboard Shortcuts

Jotter is designed to be highly accessible and efficient to navigate using keyboard shortcuts. 

> [!NOTE]
> Global keyboard shortcuts are automatically disabled whenever you are focused inside form elements, text areas, search inputs, or editable dropdowns to prevent accidental triggers while typing.

---

## Global Board Shortcuts

These shortcuts are active on the main kanban board view when you are not actively editing a task.

| Shortcut | Action | Description |
| :--- | :--- | :--- |
| <kbd>q</kbd> | **Create Task** | Instantly opens the task creation modal for the default (first) column. |
| <kbd>i</kbd> | **Capture Task** | Opens the task creation modal in the project chosen under *Settings → Project for quick capture*, from any page. Does nothing when no project is chosen. <kbd>q</kbd> does the same on a page that has no project of its own. |
| <kbd>Shift</kbd> + <kbd>Q</kbd> | **Create Urgent Task** | Instantly opens the task creation modal pre-populated with highest priority (urgent), orange card tint, and planned for today. |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | **Search Tasks** | Opens the global task search overlay menu (to search and navigate tasks). |
| <kbd>Ctrl</kbd> + <kbd>A</kbd> | **Select All** | Selects all tasks currently visible on the board. |
| <kbd>Escape</kbd> | **Clear Selection** | Deselects all currently selected tasks. |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | **Navigate Board** | Moves focus between tasks and columns (including multi-column grids). |
| <kbd>Space</kbd> | **Toggle Selection** | Selects or deselects the currently focused task for multi-selection. |
| <kbd>Enter</kbd> | **Open Task** | Opens the currently focused task. |
| <kbd>e</kbd> | **Edit Task** | Opens the currently focused task directly in edit mode. |
| <kbd>Shift</kbd> + <kbd>V</kbd> | **Mark Done** | Marks the selected task(s) (or focused task) as done. |

---

## With Tasks Selected

With one or more tasks selected, a key opens the matching menu of the bulk action bar. Inside an open menu:
- <kbd>1</kbd> to <kbd>9</kbd> pick the entry in that position (<kbd>0</kbd> clears Priority, Color, or Date; not in the tag menu, where you type).
- <kbd>↑</kbd> / <kbd>↓</kbd> and <kbd>Enter</kbd> navigate and select in **Move to column**, **Move to project**, **Due date**, and **Planned date**.
- <kbd>t</kbd> (Today), <kbd>o</kbd> (Tomorrow), <kbd>w</kbd> (This Week), and <kbd>u</kbd> (Clear) work in **Due date** and **Planned date**.
- <kbd>Escape</kbd> closes the open submenu without clearing your task selection.

| Shortcut | Menu |
| :--- | :--- |
| <kbd>t</kbd> | **Tags** |
| <kbd>p</kbd> | **Priority** |
| <kbd>m</kbd> | **Move to column** |
| <kbd>Shift</kbd> + <kbd>M</kbd> | **Move to project** |
| <kbd>d</kbd> | **Due date** |
| <kbd>s</kbd> | **Planned date** |
| <kbd>c</kbd> | **Color** |
| <kbd>Shift</kbd> + <kbd>V</kbd> | **Mark done** (immediate action) |

---

## Modals & Dialogs

These shortcuts apply when a modal (such as Task Detail, Task Create, or Settings) is currently open.

| Shortcut | Action | Description |
| :--- | :--- | :--- |
| <kbd>e</kbd> | **Edit Mode** | Switches the Task Detail modal from view mode to edit mode. |
| <kbd>Escape</kbd> | **Exit Edit / Close Modal** | In Task Detail edit mode, saves any changes (or cancels if unchanged) and returns to view mode. Otherwise closes the active dialog or modal. |
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> | **Save Changes** | Saves your edits inside the Task Detail editor view. |
| <kbd>Alt</kbd> + <kbd>D</kbd> | **Toggle Dictation** | Starts or stops voice dictation while focused in task title inputs. |
