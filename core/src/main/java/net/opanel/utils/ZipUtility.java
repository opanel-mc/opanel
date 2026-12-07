package net.opanel.utils;

import java.io.*;
import java.nio.file.DirectoryStream;
import java.nio.file.FileVisitOption;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.zip.*;

public class ZipUtility {
    public static void zip(Path sourceDirPath, Path zipPath) throws IOException {
        zip(sourceDirPath, zipPath, Map.of());
    }

    /**
     * Additional directories are keyed by their relative path inside the archived source folder.
     * Their files take precedence over source files at the same archive path.
     */
    public static void zip(Path sourceDirPath, Path zipPath, Map<Path, Path> additionalDirectories) throws IOException {
        Path archiveRoot = sourceDirPath.toAbsolutePath().normalize().getFileName();
        if(archiveRoot == null || !Files.isDirectory(sourceDirPath)) throw new IOException("Cannot read directory: "+ sourceDirPath);
        Set<String> entries = new HashSet<>();
        try(ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(zipPath))) {
            for(Map.Entry<Path, Path> directory : additionalDirectories.entrySet()) {
                Path relative = directory.getKey().normalize();
                if(relative.isAbsolute() || relative.startsWith("..")) throw new IOException("Invalid ZIP directory: "+ relative);
                // As with copying a split dimension, traverse only its own subdirectories.
                addFolderToZos(directory.getValue().toRealPath(), archiveRoot.resolve(relative), zos, entries, Set.of());
            }
            addFolderToZos(sourceDirPath, archiveRoot, zos, entries, Set.of(FileVisitOption.FOLLOW_LINKS));
        }
    }

    private static void addDirectoryEntry(String name, ZipOutputStream zos, Set<String> entries) throws IOException {
        if(!entries.add(name +"/")) return;
        if(entries.contains(name)) throw new IOException("Conflicting file and directory in ZIP: "+ name);

        // A mounted dimension can have parents that do not exist in the main save.
        int separator = name.lastIndexOf('/');
        if(separator >= 0) addDirectoryEntry(name.substring(0, separator), zos, entries);
        zos.putNextEntry(new ZipEntry(name +"/"));
        zos.closeEntry();
    }

    private static void addFolderToZos(
        Path folder,
        Path archiveFolder,
        ZipOutputStream zos,
        Set<String> entries,
        Set<FileVisitOption> options
    ) throws IOException {
        if(!Files.isDirectory(folder)) throw new IOException("Cannot read directory: "+ folder);

        Files.walkFileTree(folder, options, Integer.MAX_VALUE, new SimpleFileVisitor<>() {
            private String entryName(Path path) {
                return archiveFolder.resolve(folder.relativize(path)).toString().replace(File.separatorChar, '/');
            }

            @Override
            public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) throws IOException {
                if(!dir.equals(folder) && dir.getFileName().toString().endsWith("session.lock")) return FileVisitResult.SKIP_SUBTREE;
                
                String name = entryName(dir);
                if(entries.contains(name)) {
                    // A higher-priority file can replace an empty directory in the archive.
                    try(DirectoryStream<Path> children = Files.newDirectoryStream(dir)) {
                        if(!children.iterator().hasNext()) return FileVisitResult.SKIP_SUBTREE;
                    }
                }
                
                addDirectoryEntry(name, zos, entries);
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                if(file.getFileName().toString().endsWith("session.lock")) return FileVisitResult.CONTINUE;
                if(attrs.isSymbolicLink() && Files.isDirectory(file)) return FileVisitResult.CONTINUE;

                String entryName = entryName(file);
                if(entries.contains(entryName +"/")) throw new IOException("Conflicting file and directory in ZIP: "+ entryName);
                if(entries.add(entryName)) {
                    zos.putNextEntry(new ZipEntry(entryName));
                    Files.copy(file, zos);
                    zos.closeEntry();
                }
                return FileVisitResult.CONTINUE;
            }
        });
    }

    public static void unzip(Path zipPath, Path targetDirPath) throws IOException {
        Path targetDir = targetDirPath.toAbsolutePath().normalize();
        Files.createDirectories(targetDir);

        try(ZipInputStream zin = new ZipInputStream(new BufferedInputStream(Files.newInputStream(zipPath)))) {
            ZipEntry entry;
            while((entry = zin.getNextEntry()) != null) {
                Path entryPath = targetDir.getFileSystem().getPath(entry.getName());
                Path filePath = targetDir.resolve(entryPath).normalize();
                if(entryPath.getRoot() != null || !filePath.startsWith(targetDir)) {
                    throw new ZipException("Zip slip detected.");
                }
                if(entry.isDirectory()) {
                    Files.createDirectories(filePath);
                } else {
                    Files.createDirectories(filePath.getParent());
                    try(OutputStream output = Files.newOutputStream(filePath)) {
                        zin.transferTo(output);
                    }
                }
                zin.closeEntry();
            }
        }
    }
}
