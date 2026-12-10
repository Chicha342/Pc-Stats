-- Early builds could store a FileDescription with trailing garbage after a NUL.
UPDATE apps
SET display_name = substr(display_name, 1, instr(display_name, char(0)) - 1)
WHERE instr(display_name, char(0)) > 1;
